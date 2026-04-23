import type { Embed, EmbedAuthor, EmbedField, EmbedFooter, EmbedImage } from "./types";

/**
 * Fluent builder for constructing Discord embed payloads.
 */
export class EmbedBuilder {
  #embed: Embed = {};

  setTitle(title: string): this {
    this.#embed.title = title;
    return this;
  }

  setDescription(description: string): this {
    this.#embed.description = description;
    return this;
  }

  setURL(url: string): this {
    this.#embed.url = url;
    return this;
  }

  setColor(color: number): this {
    this.#embed.color = color;
    return this;
  }

  setTimestamp(timestamp: Date | string = new Date()): this {
    this.#embed.timestamp =
      typeof timestamp === "string" ? timestamp : timestamp.toISOString();
    return this;
  }

  setAuthor(author: EmbedAuthor): this {
    this.#embed.author = author;
    return this;
  }

  setFooter(footer: EmbedFooter): this {
    this.#embed.footer = footer;
    return this;
  }

  setImage(image: EmbedImage | string): this {
    this.#embed.image = typeof image === "string" ? { url: image } : image;
    return this;
  }

  setThumbnail(thumbnail: EmbedImage | string): this {
    this.#embed.thumbnail =
      typeof thumbnail === "string" ? { url: thumbnail } : thumbnail;
    return this;
  }

  addFields(...fields: EmbedField[]): this {
    this.#embed.fields = [...(this.#embed.fields ?? []), ...fields];
    return this;
  }

  toJSON(): Embed {
    return { ...this.#embed, fields: this.#embed.fields ? [...this.#embed.fields] : undefined };
  }
}
