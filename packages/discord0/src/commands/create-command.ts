import { ApplicationCommandOptionType } from "discord-api-types/v10";

class Command {
  description: string;

  constructor(description: string) {
    this.description = description;
  }

  options(options: ApplicationCommandOptionType[]): this {
    this.options = options;
    return this;
  }

  handler(fn: (...args: any[]) => void): this {
    this.handler = fn;
    return this;
  }
}

export function createCommand(description: string): Command {
  return new Command(description);
}
