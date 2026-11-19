import { describe, expect, it } from "vitest";
import { DEFAULT_TEMPLATES, findFillIns, renderEmail, renderHtml, renderSubject, renderText, type Vars } from "@/lib/email-format";

const vars: Vars = {
  event_name: "Father's Heart Ministries | Food Packing",
  event_heading: { text: "Father's Heart Ministries | Food Packing (4 CS)", heading: true },
  description: "Serve <food> & *clean* up",
  location: { text: "545 East 11th Street", href: "https://maps.example/?q=545" },
  event_link: "https://portal.example/events/x",
  instructions: "",
  penalty: "-1",
};

describe("email templates", () => {
  it("fills subjects as plain text", () => {
    expect(renderSubject("[CONFIRMED] {{event_name}}", vars)).toBe("[CONFIRMED] Father's Heart Ministries | Food Packing");
  });

  it("escapes event text and never reads it as formatting", () => {
    const html = renderHtml("*{{description}}*", vars);
    expect(html).toContain("<em>Serve &lt;food&gt; &amp; *clean* up</em>");
  });

  it("renders bold, links with placeholder urls, headings and paragraphs", () => {
    const html = renderHtml("**Location:** {{location}}\n{{event_heading}}\n\nSee [the page]({{event_link}}).", vars);
    expect(html).toContain("<strong>Location:</strong> <a href=\"https://maps.example/?q=545\"");
    expect(html).toContain("color:#a6192e");
    expect(html).toContain('<a href="https://portal.example/events/x" style="color:#1155cc">the page</a>');
    expect(html.match(/<p /g)).toHaveLength(2);
  });

  it("drops lines whose placeholders are all empty", () => {
    expect(renderText("A\n{{instructions}}\nB", vars)).toBe("A\nB");
    expect(renderText("A\n**Note:** {{instructions}}\nB", vars)).toBe("A\nB");
  });

  it("keeps unknown placeholders visible", () => {
    expect(renderText("Hi {{nope}}", vars)).toBe("Hi {{nope}}");
  });

  it("finds fill-ins, including inside links", () => {
    const t = DEFAULT_TEMPLATES.action_required;
    expect(findFillIns(t.subject, t.body)).toEqual(["registration link", "deadline"]);
    expect(renderHtml("using [this link]([[registration link]])", vars)).toContain("<mark");
  });

  it("plain text spells out links and strips markup", () => {
    expect(renderText("**Hi** see [page]({{event_link}}) at {{location}}", vars)).toBe("Hi see page (https://portal.example/events/x) at 545 East 11th Street");
  });

  it("leaves the signature's star row alone", () => {
    expect(renderHtml(DEFAULT_TEMPLATES.signature.body, vars)).toContain("* * * * *");
  });

  it("appends the signature to every default", () => {
    const out = renderEmail(DEFAULT_TEMPLATES.confirmed, DEFAULT_TEMPLATES.signature.body, vars);
    expect(out.text).toContain("bap.mu.cs@gmail.com");
    expect(out.html).toContain("color:#80868b");
  });
});
