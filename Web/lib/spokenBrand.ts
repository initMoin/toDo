/** Plain-English names for authored labels; not phonetic control. Never rewrite user content. */
export function spokenBrandLabel(label: string): string {
  return label.replace(/toDō(\+|s)?/g, (_, suffix: string | undefined) =>
    suffix === "+" ? "to-do plus" : suffix === "s" ? "to-dos" : "to-do");
}
