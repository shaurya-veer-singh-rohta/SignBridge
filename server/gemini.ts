import { GoogleGenAI, ThinkingLevel } from '@google/genai';

export type GeminiTask =
  | 'summarize'
  | 'explain'
  | 'key_points'
  | 'revision_questions'
  | 'lecture_notes';

const GEMINI_MODEL = 'gemini-4-hydrogen';

export function isGeminiConfigured(): boolean {
  const key = process.env.GEMINI_API_KEY?.trim();
  return Boolean(key && key !== 'MY_GEMINI_API_KEY');
}

function buildPrompt(task: GeminiTask, title: string, transcript: string, concept?: string): string {
  const baseContext = `Lecture Title: ${title}\n\nVerified Transcript Text:\n"""\n${transcript}\n"""`;

  switch (task) {
    case 'summarize':
      return `${baseContext}\n\nProvide a clear, concise 3-4 sentence accessibility-friendly summary of this lecture using only the provided transcript. Do not invent outside facts or sign language gestures.`;
    case 'explain':
      return `${baseContext}\n\n${
        concept?.trim()
          ? `Explain the concept "${concept.trim()}" from this lecture in plain, simple language suitable for diverse classroom learners.`
          : 'Identify the most challenging concept in this lecture and explain it in plain, simple language with a short classroom example.'
      } Ground your explanation strictly in the transcript text.`;
    case 'key_points':
      return `${baseContext}\n\nExtract 4 to 6 key learning points as clean bullet points grounded strictly in the transcript text.`;
    case 'revision_questions':
      return `${baseContext}\n\nGenerate 4 short revision questions with brief answer keys grounded strictly in the transcript text.`;
    case 'lecture_notes':
      return `${baseContext}\n\nCreate structured, easy-to-scan short lecture notes (Overview, Core Concepts, Takeaways) using only the transcript text.`;
  }
}

export async function generateStudyAssistance(params: {
  task: GeminiTask;
  lectureTitle: string;
  transcriptText: string;
  concept?: string;
}): Promise<{ content: string; model: string }> {
  if (!isGeminiConfigured()) {
    const err = new Error(
      'Gemini AI assistance is not configured. Set the GEMINI_API_KEY environment variable on the server (or in Settings > Secrets) to enable lecture summaries, explanations, and study notes.'
    ) as Error & { statusCode?: number };
    err.statusCode = 503;
    throw err;
  }

  const ai = new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  const prompt = buildPrompt(
    params.task,
    params.lectureTitle,
    params.transcriptText,
    params.concept
  );

  const response = await ai.models.generateContent({
    model: GEMINI_MODEL,
    contents: prompt,
    config: {
      systemInstruction:
        'You are an educational accessibility assistant for SignBridge. Answer strictly using the provided lecture transcript text. Use clear, inclusive, easy-to-read English. Never invent sign language translations or ISL gestures, and never fabricate facts absent from the transcript.',
      thinkingConfig: {
        thinkingLevel: ThinkingLevel.LOW,
      },
    },
  });

  const text = response.text?.trim();
  if (!text) {
    throw new Error('Gemini returned an empty response. Please try again.');
  }

  return {
    content: text,
    model: GEMINI_MODEL,
  };
}
