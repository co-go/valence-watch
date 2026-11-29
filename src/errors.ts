export class ParseError extends Error {
  override name = "ParseError";
}

export class ConfigError extends Error {
  override name = "ConfigError";
}

export class DiscordError extends Error {
  override name = "DiscordError";
  status: number;
  body: string;
  constructor(status: number, body: string) {
    super(`Discord webhook returned HTTP ${status}: ${body}`);
    this.status = status;
    this.body = body;
  }
}
