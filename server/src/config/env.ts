import 'dotenv/config';

export interface Environment {
  port: number;
  corsOrigin: string;
  nodeEnv: 'development' | 'test' | 'production';
}

function parsePort(value: string | undefined): number {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : 3001;
}

export function getEnvironment(): Environment {
  const nodeEnv = process.env.NODE_ENV ?? 'development';
  const normalizedNodeEnv =
    nodeEnv === 'production' || nodeEnv === 'test' ? nodeEnv : 'development';

  return {
    port: parsePort(process.env.PORT),
    corsOrigin: process.env.CORS_ORIGIN ?? '*',
    nodeEnv: normalizedNodeEnv,
  };
}
