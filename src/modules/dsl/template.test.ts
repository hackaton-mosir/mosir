import { describe, expect, it } from "vitest";
import { UNKNOWN } from "./expr";
import { TemplateError, parseTemplate, renderTemplate, type RenderHooks } from "./template";

const hooks: RenderHooks = {
  filter: (name, value) => (name === "upper" ? String(value).toUpperCase() : value),
  embed: (name, args) => `[${name}:${args.length}]`,
  show: (value) => (value === null || value === undefined ? "" : String(value)),
};
const render = (src: string, vars: Record<string, unknown>) =>
  renderTemplate(parseTemplate(src), { lookup: (n) => (n in vars ? vars[n] : UNKNOWN) }, hooks);

describe("message templates", () => {
  it("interpolates expressions with filters", async () => {
    expect(await render("Cześć {{ customer.name | upper }}!", { customer: { name: "Ala" } })).toBe("Cześć ALA!");
  });

  it("picks the first matching if/elif branch, else the else branch", async () => {
    const src = "{% if n > 2 %}dużo{% elif n > 0 %}trochę{% else %}nic{% endif %}";
    expect(await render(src, { n: 5 })).toBe("dużo");
    expect(await render(src, { n: 1 })).toBe("trochę");
    expect(await render(src, { n: 0 })).toBe("nic");
  });

  it("hands embeds to the renderer without evaluating their arguments", async () => {
    expect(await render('{{ @button("Otwórz", furtka.open) }} {{ @map }}', {})).toBe("[button:2] [map:0]");
  });

  it("has no loops and reports unknown statements and unclosed blocks with positions", () => {
    expect(() => parseTemplate("{% for x in y %}{% endfor %}")).toThrow(/pętli nie ma/);
    expect(() => parseTemplate("a {% if x %} b")).toThrow(TemplateError);
    try { parseTemplate("abc {{ x == }}"); } catch (e) { expect((e as TemplateError).at).toBeGreaterThanOrEqual(6); }
  });
});
