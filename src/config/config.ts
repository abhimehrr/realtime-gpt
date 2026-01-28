import "dotenv/config";

// Configs
export const CONFIG = {
  // Server
  SERVER: {
    PORT: parseInt(process.env.PORT ?? "3000", 10),
    HOST: process.env.HOST ?? "localhost",
    ENV: process.env.NODE_ENV ?? "development",
  },

  // Azure OpenAI Configuration
  AZURE_OPENAI: {
    API_KEY: process.env.AZURE_OPENAI_API_KEY ?? "",
    ENDPOINT: process.env.AZURE_OPENAI_ENDPOINT ?? "https://mithi-m98a92xc-eastus2.openai.azure.com/",
    // Realtime deployment + version
    DEPLOYMENT: process.env.AZURE_OPENAI_DEPLOYMENT ?? "gpt-realtime",
    API_VERSION: process.env.AZURE_OPENAI_API_VERSION ?? "2025-08-28",
    // Chat (gpt-35-turbo) deployment used to analyze CV text
    CHAT_DEPLOYMENT: process.env.AZURE_OPENAI_CHAT_DEPLOYMENT ?? "gpt-35-turbo",
    CHAT_API_VERSION: process.env.AZURE_OPENAI_CHAT_API_VERSION ?? "2025-03-01-preview",
  },

  // OpenAI API Key (fallback)
  OPENAI_API_KEY: process.env.OPENAI_API_KEY ?? "",

  // AWS S3 configuration for session uploads
  S3: {
    REGION: process.env.AWS_REGION ?? "ap-south-1",
    ACCESS_KEY_ID: process.env.AWS_ACCESS_KEY_ID ?? "",
    SECRET_ACCESS_KEY: process.env.AWS_SECRET_ACCESS_KEY ?? "",
    BUCKET_NAME: process.env.AWS_BUCKET_NAME ?? "",
  },
};
