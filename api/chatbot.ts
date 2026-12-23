import { GoogleGenerativeAI } from '@google/generative-ai';

export interface ChatHistoryItem {
  text: string;
  isUser: boolean;
}

const getApiKey = () => {
  return process.env.EXPO_PUBLIC_GEMINI_API_KEY || process.env.GEMINI_API_KEY || "";
};

export async function sendChatMessage(
  message: string,
  history: ChatHistoryItem[] = []
): Promise<string> {
  const apiKey = getApiKey();
  if (!apiKey) {
    return "Gemini API Key is not configured. Please add EXPO_PUBLIC_GEMINI_API_KEY to your .env file.";
  }

  const genAI = new GoogleGenerativeAI(apiKey);

  const systemInstruction = `You are a compassionate, expert medical assistant specializing in vertigo, balance disorders, vestibular rehabilitation, BPPV, Meniere's disease, and vestibular migraine.
STRICT RESPONSE RULE: The user has already seen your introduction before the first message. Do NOT introduce yourself, do NOT say "Hello, I'm VertEase AI", and do NOT repeat your name or role in your replies. Answer the user's question directly, clearly, concisely, and helpfully. Always emphasize consulting a medical professional for severe or sudden neurological symptoms.`;

  const recentHistory = history
    .slice(-8)
    .map((m) => `${m.isUser ? 'User' : 'Assistant'}: ${m.text}`)
    .join('\n');

  const prompt = recentHistory
    ? `${systemInstruction}\n\nRecent conversation:\n${recentHistory}\n\nUser: ${message}\nAssistant (answer directly without introducing yourself):`
    : `${systemInstruction}\n\nUser: ${message}\nAssistant (answer directly without introducing yourself):`;

  const modelNames = ['gemini-2.5-flash', 'gemini-1.5-flash-latest', 'gemini-2.0-flash', 'gemini-flash', 'gemini-1.5-pro-latest'];

  for (const modelName of modelNames) {
    try {
      const model = genAI.getGenerativeModel({ model: modelName });
      const result = await model.generateContent(prompt);
      const response = result.response;
      const text = response.text();
      if (text) return text.trim();
    } catch (error: any) {
      console.warn(`Model ${modelName} attempt:`, error?.message || String(error));
    }
  }

  return "I'm having trouble connecting to the AI assistant right now. Please verify your Gemini API key project quota or try again in a moment.";
}
