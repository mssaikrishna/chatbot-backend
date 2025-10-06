import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import fetch from 'node-fetch';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 5000;

app.use(cors({
  origin: ['http://localhost:4200', 'http://localhost:3000'],
  credentials: true
}));
app.use(express.json());

// Initialize OpenAI client
// const openai = new OpenAI({
//   apiKey: process.env.OPENAI_API_KEY
// });

// Health check endpoint
app.get('/api/chat', (req, res) => {
  res.json({ message: 'AI Chat API is running!' });
});

// API route for chat
app.post('/api/chat', async (req, res) => {
  try {
    const { message } = req.body;

    if (!message) {
      return res.status(400).json({ error: 'Message is required' });
    }

    // Ensure API key is present
    if (!process.env.HF_API_KEY) {
      return res.status(500).json({ error: 'HF_API_KEY is not set on the server' });
    }

    const hfResponse = await fetch("https://api-inference.huggingface.co/models/mistralai/Mistral-7B-Instruct-v0.3", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${process.env.HF_API_KEY}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        inputs: message,
        parameters: {
          max_new_tokens: 100,
          temperature: 0.7,
          top_p: 0.9,
          return_full_text: false
        }
      })
    });
    
    
    // Attempt to parse JSON; if response is not JSON (e.g., plain "Not Found"), fall back to text
    let data;
    const contentType = hfResponse.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
      data = await hfResponse.json();
    } else {
      const textBody = await hfResponse.text();
      // Handle non-JSON errors clearly
      if (!hfResponse.ok) {
        const notFoundHint = hfResponse.status === 404 ? ' (Model not found or private. Check model name or access permissions.)' : '';
        return res.status(hfResponse.status).json({ error: `${textBody || 'Hugging Face API error'}${notFoundHint}` });
      }
      // If OK but not JSON (unexpected), wrap as generic payload
      data = { generated_text: textBody };
    }

    // Handle model loading or API errors
    if (!hfResponse.ok) {
      // When model is loading, HF returns 503 with estimated_time
      if (hfResponse.status === 503 && data && data.estimated_time) {
        return res.status(503).json({ error: `Model is loading, try again in ~${Math.ceil(data.estimated_time)}s` });
      }
      const messageText = (data && (data.error || data.message)) || 'Hugging Face API error';
      return res.status(hfResponse.status).json({ error: messageText });
    }

    // Possible shapes:
    // 1) [{ generated_text: "..." }]
    // 2) { generated_text: "..." }
    // 3) { conversation: { generated_responses: ["..."] } }
    let reply = "Hmm, I couldn't generate a reply 🤔";
    if (Array.isArray(data) && data[0]?.generated_text) {
      reply = data[0].generated_text;
    } else if (data && typeof data === 'object' && data.generated_text) {
      reply = data.generated_text;
    } else if (data && data.conversation && Array.isArray(data.conversation.generated_responses) && data.conversation.generated_responses.length > 0) {
      reply = data.conversation.generated_responses[data.conversation.generated_responses.length - 1];
    }

    return res.json({ reply });
  } catch (error) {
    console.error('Error with Hugging Face API:', error);
    res.status(500).json({ error: 'Something went wrong' });
  }
});

app.listen(PORT, () => {
  console.log(`✅ Server running on http://localhost:${PORT}`);
});
