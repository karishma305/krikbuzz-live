import { GoogleGenAI } from '@google/genai';
import {
  type BallEvent,
  type InningsSummaryResponse,
  type MatchConfig,
  answerMatchQuestionFromData,
  buildBallOutcomeLabel,
  buildComputedInningsSummary,
  buildMatchFactContext,
} from '../src/shared/cricket.ts';

const MODEL_NAME = 'gemini-helium';

function getClient(): GoogleGenAI | null {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

// Fast deterministic blocklist so abusive chat messages always return HTTP 422
// even if the Gemini key is absent or rate-limited.
const ABUSIVE_PATTERNS: RegExp[] = [
  /\b(idiot|moron|stupid|loser|scumbag|trash|dumbass|asshole|bastard|bitch|fuck|fucking|shit|cunt|dick|slut|whore|retard|nigger|faggot|kike)\b/i,
  /\b(kill yourself|kys|i will kill you|die you|go die|beat you up|hurt you|stab you)\b/i,
  /\b(shut up|you suck|piece of shit|go to hell)\b/i,
];

export function deterministicModerationCheck(text: string): { allowed: boolean; reason: string } {
  const normalized = text.trim();
  if (!normalized) {
    return { allowed: false, reason: 'Message cannot be empty.' };
  }
  for (const pattern of ABUSIVE_PATTERNS) {
    if (pattern.test(normalized)) {
      return { allowed: false, reason: 'Message contains abusive or harassing language.' };
    }
  }
  return { allowed: true, reason: 'ok' };
}

export async function moderateChatMessage(text: string): Promise<{ allowed: boolean; reason: string }> {
  const quickCheck = deterministicModerationCheck(text);
  if (!quickCheck.allowed) {
    return quickCheck;
  }

  const ai = getClient();
  if (!ai) {
    return { allowed: true, reason: 'ok' };
  }

  try {
    const interaction = await Promise.race([
      ai.interactions.create({
        model: MODEL_NAME,
        input: `Classify whether this live cricket fan chat message is safe or abusive/toxic/harassing/hateful/threatening.\nMessage: "${text.slice(0, 400)}"`,
        system_instruction:
          'You are a strict live sports chat moderator. Allow normal cricket excitement, friendly banter, and opinions about teams or players. Block insults aimed at people, profanity, hate speech, harassment, slurs, spam scams, or threats. Respond with JSON only.',
        generation_config: { thinking_level: 'minimal' },
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              allowed: { type: 'boolean' },
              reason: { type: 'string' },
            },
            required: ['allowed', 'reason'],
          },
        },
      }),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error('MODERATION_TIMEOUT')), 3000)),
    ]);

    const raw = interaction.output_text?.trim();
    if (!raw) return { allowed: true, reason: 'ok' };
    const parsed = JSON.parse(raw) as { allowed?: boolean; reason?: string };
    if (parsed.allowed === false) {
      return {
        allowed: false,
        reason: parsed.reason || 'Message flagged by moderation policy.',
      };
    }
    return { allowed: true, reason: 'ok' };
  } catch {
    // Graceful fallback so normal fan chat isn't blocked if Gemini is unavailable/rate-limited
    return { allowed: true, reason: 'ok' };
  }
}

export async function generateAICommentary(ball: BallEvent): Promise<string | null> {
  const ai = getClient();
  if (!ai) return null;

  const ballData = JSON.stringify({
    innings: ball.innings,
    overLabel: ball.overLabel,
    batter: ball.batter,
    bowler: ball.bowler,
    outcome: buildBallOutcomeLabel(ball),
    runsBat: ball.runsBat,
    runsExtra: ball.runsExtra,
    extraType: ball.extraType,
    totalRuns: ball.totalRuns,
    isWicket: ball.isWicket,
    wicketType: ball.wicketType ?? null,
    scoreAfterBall: `${ball.inningsRuns}/${ball.inningsWickets}`,
    oversAfterBall: ball.inningsOvers,
  });

  try {
    const interaction = await Promise.race([
      ai.interactions.create({
        model: MODEL_NAME,
        input: `Ball event data: ${ballData}`,
        system_instruction:
          'Write exactly ONE crisp, punchy line of cricket commentary (max 22 words) strictly using ONLY the provided ball data. Do not invent field placements, speeds, player histories, or numbers not in the data. Plain text only, no quotes.',
        generation_config: { thinking_level: 'minimal' },
        store: false,
      }),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error('COMMENTARY_TIMEOUT')), 2500)),
    ]);

    const text = interaction.output_text?.trim().replace(/\s+/g, ' ').replace(/^["']|["']$/g, '');
    if (!text) return null;
    return text.slice(0, 220);
  } catch {
    return null;
  }
}

export async function askMatchAI(
  match: MatchConfig,
  allBalls: BallEvent[],
  question: string,
): Promise<string> {
  const cleanQuestion = question.trim();
  if (!cleanQuestion) {
    return 'Please ask a question about the match data.';
  }

  const ai = getClient();
  if (!ai) {
    return answerMatchQuestionFromData(match, allBalls, cleanQuestion);
  }

  const facts = buildMatchFactContext(match, allBalls);

  try {
    const interaction = await Promise.race([
      ai.interactions.create({
        model: MODEL_NAME,
        input: `MATCH DATA:\n${facts}\n\nUSER QUESTION: ${cleanQuestion.slice(0, 400)}`,
        system_instruction:
          "You are the Krikbuzz Live match fact assistant. Answer strictly and concisely using ONLY the numbers and facts inside MATCH DATA. Never invent statistics, speeds, weather, player ages, predictions, odds, umpires, toss results, or anything not present in MATCH DATA. If MATCH DATA cannot answer the question, explicitly say you don't have that information in the stored match data.",
        generation_config: { thinking_level: 'low' },
        store: false,
      }),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error('ASK_TIMEOUT')), 6000)),
    ]);

    const text = interaction.output_text?.trim();
    if (!text) {
      return answerMatchQuestionFromData(match, allBalls, cleanQuestion);
    }
    return text;
  } catch {
    return answerMatchQuestionFromData(match, allBalls, cleanQuestion);
  }
}

export async function generateInningsSummaryAI(
  match: MatchConfig,
  allBalls: BallEvent[],
  inningsNumber?: 1 | 2,
): Promise<InningsSummaryResponse> {
  const fallback = buildComputedInningsSummary(match, allBalls, inningsNumber);
  const ai = getClient();
  if (!ai || allBalls.length === 0) {
    return fallback;
  }

  const facts = buildMatchFactContext(match, allBalls);

  try {
    const interaction = await Promise.race([
      ai.interactions.create({
        model: MODEL_NAME,
        input: `MATCH DATA:\n${facts}\n\nGenerate a concise summary of Innings ${fallback.innings} (${fallback.battingTeam}) with exactly 3 bullet highlights using only numbers present in MATCH DATA.`,
        system_instruction:
          'Return JSON with "summary" (1-2 crisp sentences) and "highlights" (array of exactly 3 short factual highlight strings). Never invent numbers or facts outside MATCH DATA.',
        generation_config: { thinking_level: 'low' },
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              summary: { type: 'string' },
              highlights: {
                type: 'array',
                items: { type: 'string' },
              },
            },
            required: ['summary', 'highlights'],
          },
        },
      }),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error('SUMMARY_TIMEOUT')), 6000)),
    ]);

    const raw = interaction.output_text?.trim();
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as { summary?: string; highlights?: string[] };
    const highlights = Array.isArray(parsed.highlights)
      ? parsed.highlights.filter((h) => typeof h === 'string' && h.trim().length > 0).slice(0, 3)
      : [];

    if (!parsed.summary || highlights.length < 3) {
      return fallback;
    }

    return {
      matchId: match.id,
      innings: fallback.innings,
      battingTeam: fallback.battingTeam,
      summary: parsed.summary.trim(),
      highlights,
      generatedAt: new Date().toISOString(),
      source: 'ai',
    };
  } catch {
    return fallback;
  }
}
