import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import { z } from 'zod';

// Load .env from backend dir so OPENAI_API_KEY works regardless of cwd (e.g. running from project root)
const backendDir = path.resolve(__dirname, '..');
dotenv.config({ path: path.join(backendDir, '.env') });
dotenv.config({ path: path.join(backendDir, 'local.env'), override: false });
dotenv.config({ path: path.join(backendDir, 'dist', '.env'), override: false });

let portSource: Record<string, unknown> = process.env;
const localEnvPath = path.join(backendDir, 'local.env');
if (!process.env['PORT'] && fs.existsSync(localEnvPath)) {
    const configFile = fs.readFileSync(localEnvPath, 'utf-8');
    portSource = { ...portSource, ...dotenv.parse(configFile) };
}

const configSchema = z.object({
    PORT: z.coerce.number().default(3000),
});

export const config = configSchema.parse(portSource);
