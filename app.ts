import express from "express";
import path from "path";
import { Request, Response } from "express";
import { fileURLToPath } from "url";
import cors from "cors";
import dotenv from "dotenv";

// Load environment variables
dotenv.config();

// Import required AWS SDK v3 clients and commands.
import {
  BedrockRuntimeClient,
  InvokeModelCommand,
} from "@aws-sdk/client-bedrock-runtime";

// --- 1. Configure the Clients ---
const bedrockClient = new BedrockRuntimeClient({
  region: process.env.AWS_REGION || "us-east-1",
  credentials: {
    accessKeyId: "BedrockAPIKey-6z6s-at-658279639534",
    secretAccessKey:
      "ABSKQmVkcm9ja0FQSUtleS02ejZzLWF0LTY1ODI3OTYzOTUzNDpKdzVnTVkzWWRYVDRlQ012aVdIZ2huVnYwYUQxWTFKdjBWci8reGo2YmpLdHlac2pLeTAyWThWTE9kOD0=",
  },
});

// --- 2. Define Constants ---
const modelId = process.env.BEDROCK_MODEL_ID || "openai.gpt-oss-120b-1:0";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const port = process.env.PORT || 3000;

interface Word {
  id: string;
  orang_asli: string;
  english: string;
  pronunciation?: string;
  category: string;
  example_sentence?: string;
  audio_url?: string;
}

// Middleware
app.use(
  cors({
    origin: [
      process.env.FRONTEND_URL || "http://localhost:5173",
      "http://localhost:3000",
      "http://localhost:3001",
      "http://localhost:8080",
      "http://127.0.0.1:5500",
      "http://localhost:5175"
    ],
    credentials: true,
    methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
  })
);
app.use(express.json());
app.use(express.static(path.join(__dirname)));

app.get("/", (req: Request, res: Response) => {
  res.json({ message: "Hello World", req: req.body });
});

app.get("/word-list", async (req: Request, res: Response) => {
  try {
    const {
      page = 1,
      limit = 10,
      query = "",
      category = "",
    } = req.query as {
      page: string;
      limit: string;
      query: string;
      category: string;
    };

    // Fetch data from database
    let apiUrl = `https://q17d7ggx54.execute-api.ap-southeast-1.amazonaws.com/dev/grsmmie`;

    // If category is provided, add it to the API call
    if (category) {
      apiUrl += `?topic=${encodeURIComponent(category)}`;
    }

    const r = await fetch(apiUrl, {
      method: "GET",
    });

    if (!r.ok) {
      throw new Error(`API request failed with status ${r.status}`);
    }

    const data = await r.json();
    console.log("Word list API response:", data);

    // Filter the results based on query parameters
    let filteredWords =
      data.items.filter((item: any) => item.topic !== "general") || [];

    // Filter by search query (search in multiple fields)
    if (query) {
      filteredWords = filteredWords.filter((word: any) => {
        const searchQuery = query.toLowerCase();
        return (
          (word.english && word.english.toLowerCase().includes(searchQuery)) ||
          (word.temiar && word.temiar.toLowerCase().includes(searchQuery)) ||
          (word.demiar && word.demiar.toLowerCase().includes(searchQuery))
        );
      });
    }

    // Filter by category/topic
    if (category) {
      filteredWords = filteredWords.filter((word: any) => {
        const categoryLower = category.toLowerCase();
        return (
          (word.topic && word.topic.toLowerCase().includes(categoryLower)) ||
          (word.PK && word.PK.toLowerCase().includes(`topic#${categoryLower}`))
        );
      });
    }

    res.json({
      message: "Found word list",
      data: filteredWords,
      filters: {
        query: query || null,
        category: category || null,
      },
    });
  } catch (error) {
    console.error("Error fetching word list:", error);
    res.status(500).json({
      message: "Error fetching word list",
      error: error instanceof Error ? error.message : "Unknown error",
    });
  }
});

app.get("/categories", async (req: Request, res: Response) => {
  const r = await fetch(
    `https://q17d7ggx54.execute-api.ap-southeast-1.amazonaws.com/dev/grsmmie`,
    {
      method: "GET",
    }
  );

  const data = await r.json();

  // Extract unique topics from the API response
  let apiTopics = [];
  if (data.items && Array.isArray(data.items)) {
    apiTopics = data.items
      .map((item: any) => item.topic) // Get the topic field
      .filter((topic: string) => topic) // Remove any null/undefined topics
      .filter(
        (topic: string, index: number, arr: string[]) =>
          arr.indexOf(topic) === index
      ); // Remove duplicates
  }

  console.log("Extracted API topics:", apiTopics);

  // Combine mock categories with API topics
  const allTopics = [...new Set(apiTopics)];

  res.json({
    req: req.body,
    message: "Found categories",
    categories: allTopics, // Your original mock categories
  });
});

app.post("/chat", async (req: Request, res: Response) => {
  try {
    const { message } = req.body;

    // --- A. Invoke the Bedrock Model (OpenAI format) ---
    console.log("Sending prompt to Bedrock model...");

    const r = await fetch(
      `https://q17d7ggx54.execute-api.ap-southeast-1.amazonaws.com/dev/grsmmie?topic=${message}`,
      {
        method: "GET",
      }
    );

    const data = await r.json();
    console.log("Words with topic 'numbers':", data.items);

    const userMessage = `
You are a warm grandmother who teaches Temiar. The child asked: "${message}"

Here are canonical Temiar words and translations to use (do not invent others):
${data.items.map((item: any) => `${item.demiar} - ${item.english}`).join("\n")}

Here are some affectionate words to use:
bunga - flower
hop - happy
kenanyih - love
mej - good
mej-mej - beautiful

Task: 
First, encourage the child and be excited about the topic (not a greeting, mix in one of the affectionate words).
Teach the child the words, one per line. I want the format to be" Temiar word is English word...". 
Add a short affectionate note at the end, make it related to the topic but mix in one of the other words (1 sentence)
Add a translation for the words that you mixed in`;

    console.log("User message:", userMessage);

    // OpenAI model payload format
    const payload = {
      messages: [
        {
          role: "user",
          content: userMessage,
        },
      ],
      max_tokens: 1024,
      temperature: 0.7,
      top_p: 1.0,
      model: modelId, // OpenAI models might require this
    };

    const invokeCommand = new InvokeModelCommand({
      modelId: modelId,
      body: JSON.stringify(payload),
      contentType: "application/json",
    });

    const response = await bedrockClient.send(invokeCommand);
    const decodedBody = new TextDecoder().decode(response.body);
    const responseBody = JSON.parse(decodedBody);

    // OpenAI response format - adjust based on actual response structure
    let generatedText;
    if (responseBody.choices && responseBody.choices[0]) {
      generatedText =
        responseBody.choices[0].message?.content ||
        responseBody.choices[0].text;
    } else if (responseBody.content) {
      generatedText = responseBody.content;
    } else {
      generatedText = responseBody;
    }

    console.log("Generated text:", generatedText);
    // Clean up the response - remove reasoning tags and content
    if (typeof generatedText === "string") {
      // Remove reasoning tags and everything between them
      generatedText = generatedText.replace(
        /<reasoning>[\s\S]*?<\/reasoning>/gi,
        ""
      );

      generatedText = generatedText.trim();
    }

    res.json({
      message: "Chat completed",
      data: generatedText,
    });
  } catch (error) {
    console.error("Error calling Bedrock model:", error);
    res.status(500).json({
      message: "Error processing chat request",
      error: error instanceof Error ? error.message : "Unknown error",
    });
  }
});

app.listen(port, () => {
  console.log(`Example app listening on port ${port}`);
});
