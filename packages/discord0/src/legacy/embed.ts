import type {
  Embed,
  EmbedAuthor,
  EmbedField,
  EmbedFooter,
  EmbedImage,
} from "./types";

/**
 * Fluent builder for constructing Discord embed payloads.
 */
export class EmbedBuilder {
  #embed: Embed = {};

  /** Sets the embed title. */
  setTitle(title: string): this {
    this.#embed.title = title;
    return this;
  }

  /** Sets the embed description/body text. */
  setDescription(description: string): this {
    this.#embed.description = description;
    return this;
  }

  /** Sets the embed URL. */
  setURL(url: string): this {
    this.#embed.url = url;
    return this;
  }

  /** Sets the embed decimal color value. */
  setColor(color: number): this {
    this.#embed.color = color;
    return this;
  }

  /** Sets the embed timestamp using a `Date` or ISO timestamp string. */
  setTimestamp(timestamp: Date | string = new Date()): this {
    this.#embed.timestamp =
      typeof timestamp === "string" ? timestamp : timestamp.toISOString();
    return this;
  }

  /** Sets author metadata shown above title/description. */
  setAuthor(author: EmbedAuthor): this {
    this.#embed.author = author;
    return this;
  }

  /** Sets footer metadata shown at the bottom of the embed. */
  setFooter(footer: EmbedFooter): this {
    this.#embed.footer = footer;
    return this;
  }

  /** Sets the primary image displayed in the embed body. */
  setImage(image: EmbedImage | string): this {
    this.#embed.image = typeof image === "string" ? { url: image } : image;
    return this;
  }

  /** Sets the thumbnail image displayed at the embed edge. */
  setThumbnail(thumbnail: EmbedImage | string): this {
    this.#embed.thumbnail =
      typeof thumbnail === "string" ? { url: thumbnail } : thumbnail;
    return this;
  }

  /** Appends one or more fields to the embed. */
  addFields(...fields: EmbedField[]): this {
    this.#embed.fields = [...(this.#embed.fields ?? []), ...fields];
    return this;
  }

  /** Returns a plain Discord API embed payload. */
  toJSON(): Embed {
    return {
      ...this.#embed,
      fields: this.#embed.fields ? [...this.#embed.fields] : undefined,
    };
  }
}
