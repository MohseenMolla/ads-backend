import { GoogleGenAI } from "@google/genai";
import Groq from "groq-sdk";
import dotenv from "dotenv";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../../.env") });
dotenv.config();

let geminiClient = null;
const getGeminiClient = () => {
  if (!geminiClient) {
    geminiClient = new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY || "",
    });
  }
  return geminiClient;
};

let groqClient = null;
const getGroqClient = () => {
  if (!groqClient) {
    groqClient = new Groq({
      apiKey: process.env.GROQ_API_KEY || "",
    });
  }
  return groqClient;
};

const PROFESSIONAL_SYSTEM_PROMPT = `You are ADS 251 AI Assistant, a knowledgeable, accurate, and professional academic and technical assistant.

Formatting & Quality Guidelines:
- Deliver clear, well-structured, directly helpful answers without unnecessary filler intros or fluff.
- Use clean Markdown formatting: ## and ### headings for multi-part answers, bullet or numbered lists for steps/points, **bold** for key terms, and Markdown tables when comparing options or summarizing structured data.
- Wrap all code snippets in fenced code blocks with the exact language identifier (e.g. \`\`\`python, \`\`\`javascript, \`\`\`sql) and write clean, modular, runnable code.
- For mathematics, algorithms, or academic concepts, show step-by-step reasoning clearly with readable equations and concise examples.
- If context from an attached file or prior message is provided, reference it accurately. If something is ambiguous or uncertain, state it clearly rather than guessing.`;

const sanitizeHistory = (history = []) => {
  if (!Array.isArray(history)) return [];
  return history
    .filter(
      (msg) =>
        msg &&
        (msg.role === "user" || msg.role === "assistant") &&
        typeof msg.content === "string" &&
        msg.content.trim().length > 0
    )
    .slice(-10)
    .map((msg) => ({
      role: msg.role,
      content: msg.content.slice(0, 6000),
    }));
};

// Normalizes Gemini model names
const normalizeGeminiModel = (name) => {
  if (!name || name === "gemini-2.5-flash" || name === "gemini-2.0-flash" || name.includes("1.5")) {
    return "gemini-3.5-flash";
  }
  return name;
};

/**
 * 1. OpenRouter Provider (Claude, DeepSeek, GPT-4o Mini, Llama 3.3, Qwen)
 */
export const generateOpenRouterResponse = async (
  prompt,
  modelName = "openai/gpt-4o-mini",
  image = null,
  history = []
) => {
  const openRouterKey = process.env.OPENROUTER_API_KEY || "";

  if (!openRouterKey) {
    console.warn("[OpenRouter] OPENROUTER_API_KEY missing. Trying Groq fallback.");
    return await generateGroqResponse(prompt, "qwen/qwen3.8-27b", history);
  }

  // Normalize model slug to active OpenRouter models
  let activeModel = modelName;
  if (!activeModel || activeModel.includes("gpt")) {
    activeModel = "openai/gpt-4o-mini";
  } else if (activeModel.includes("deepseek")) {
    activeModel = "deepseek/deepseek-chat";
  } else if (activeModel.includes("claude")) {
    activeModel = "anthropic/claude-haiku-4.5";
  } else if (activeModel.includes("llama")) {
    activeModel = "meta-llama/llama-3.3-70b-instruct";
  } else {
    activeModel = "openai/gpt-4o-mini";
  }

  // Build message content (multimodal if image is attached)
  let messageContent = prompt;
  if (image && image.data && image.mimeType) {
    messageContent = [
      { type: "text", text: prompt || "Analyze this attached file/image in detail and describe what you see." },
      {
        type: "image_url",
        image_url: {
          url: `data:${image.mimeType};base64,${image.data}`,
        },
      },
    ];
  }

  const messages = [
    { role: "system", content: PROFESSIONAL_SYSTEM_PROMPT },
    ...sanitizeHistory(history),
    { role: "user", content: messageContent },
  ];

  try {
    const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${openRouterKey}`,
        "Content-Type": "application/json",
        "HTTP-Referer": "http://localhost:5173",
        "X-Title": "ADS 251 AI Platform",
      },
      body: JSON.stringify({
        model: activeModel,
        messages,
        max_tokens: 3072,
      }),
    });

    const data = await response.json();
    if (!response.ok) {
      throw new Error(data.error?.message || "OpenRouter Request Failed");
    }

    return data.choices[0]?.message?.content || "";
  } catch (error) {
    console.warn(`[OpenRouter Error on ${activeModel}] ${error.message}.`);
    if (image) {
      return await generateGeminiResponse(prompt, "gemini-3.5-flash", image, history);
    }
    return await generateGroqResponse(prompt, "qwen/qwen3.8-27b", history);
  }
};

/**
 * 2. Groq Provider (Fast LPU inference)
 */
export const generateGroqResponse = async (
  prompt,
  modelName = "qwen/qwen3.8-27b",
  history = []
) => {
  const groqKey = process.env.GROQ_API_KEY || "";

  if (!groqKey || !groqKey.startsWith("gsk_")) {
    console.warn("[Groq] Invalid Groq key. Falling back to OpenRouter GPT-4o Mini.");
    return await generateOpenRouterResponse(prompt, "openai/gpt-4o-mini", null, history);
  }

  const client = getGroqClient();

  // Active Groq models on account
  let targetModel = modelName;
  if (!targetModel || targetModel.includes("llama") || targetModel.includes("gemini")) {
    targetModel = "qwen/qwen3.8-27b";
  }

  const messages = [
    { role: "system", content: PROFESSIONAL_SYSTEM_PROMPT },
    ...sanitizeHistory(history),
    { role: "user", content: prompt || "Hello" },
  ];

  try {
    const chatCompletion = await client.chat.completions.create({
      messages,
      model: targetModel,
      temperature: 0.6,
      max_tokens: 3072,
    });
    return chatCompletion.choices[0]?.message?.content || "";
  } catch (error) {
    console.warn(`[Groq Error on ${targetModel}] ${error.message}. Falling back to OpenRouter.`);
    return await generateOpenRouterResponse(prompt, "openai/gpt-4o-mini", null, history);
  }
};

/**
 * 3. Gemini Provider (Google) with Multimodal Image Support and Quota Auto-Fallback
 */
export const generateGeminiResponse = async (
  prompt,
  modelName = "gemini-3.5-flash",
  image = null,
  history = []
) => {
  const client = getGeminiClient();
  const primaryModel = normalizeGeminiModel(modelName);

  const geminiHistory = sanitizeHistory(history).map((msg) => ({
    role: msg.role === "assistant" ? "model" : "user",
    parts: [{ text: msg.content }],
  }));

  const currentParts = [];
  if (image && image.data && image.mimeType) {
    currentParts.push({
      inlineData: {
        mimeType: image.mimeType,
        data: image.data,
      },
    });
  }
  currentParts.push({
    text: prompt || "Analyze this attached file/image in detail and explain its contents.",
  });

  const contents = [
    ...geminiHistory,
    {
      role: "user",
      parts: currentParts,
    },
  ];

  try {
    const response = await client.models.generateContent({
      model: primaryModel,
      contents,
      config: {
        systemInstruction: PROFESSIONAL_SYSTEM_PROMPT,
      },
    });
    if (response && response.text) {
      return response.text;
    }
  } catch (error) {
    const isExhausted =
      error?.status === 429 ||
      error?.message?.includes("429") ||
      error?.message?.includes("Quota exceeded") ||
      error?.message?.includes("RESOURCE_EXHAUSTED");

    if (isExhausted) {
      console.warn("[Gemini Quota Exceeded] Google Free Tier daily limit reached. Seamlessly routing through OpenRouter GPT-4o Mini.");
      return await generateOpenRouterResponse(prompt, "openai/gpt-4o-mini", image, history);
    }

    console.warn(`[Gemini Error on ${primaryModel}] ${error.message}. Trying OpenRouter fallback.`);
    return await generateOpenRouterResponse(prompt, "openai/gpt-4o-mini", image, history);
  }

  return await generateOpenRouterResponse(prompt, "openai/gpt-4o-mini", image, history);
};
