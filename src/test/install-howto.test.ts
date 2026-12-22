import { describe, expect, it } from "vitest";
import { installHowTo } from "../../scripts/install-howto.mjs";
import en from "../../public/locales/en/translation.json";
import es from "../../public/locales/es/translation.json";

describe("installHowTo (language landing pages)", () => {
  it("builds a localized install section with HowTo structured data", () => {
    const out = installHowTo(es.install, "es", "https://babycam.io/es/");
    expect(out).not.toBeNull();
    expect(out.html).toContain('id="install"');
    expect(out.html).toContain(es.install.iosStep2);
    expect(out.html).toContain(es.install.androidStep2);
    expect(out.ld["@type"]).toBe("HowTo");
    expect(out.ld.inLanguage).toBe("es");
    expect(out.ld.step).toHaveLength(6);
    expect(out.ld.step[0]).toMatchObject({ "@type": "HowToStep", position: 1, text: es.install.iosStep1 });
  });

  it("escapes HTML in translated text", () => {
    const loc = { ...en.install, iosStep1: 'Tap <b>"Share"</b> & go' };
    const out = installHowTo(loc, "en", "https://babycam.io/en/");
    expect(out.html).toContain("Tap &lt;b&gt;&quot;Share&quot;&lt;/b&gt; &amp; go");
    expect(out.html).not.toContain("<b>");
  });

  it("skips the section when a language is missing any install step, so no English is mixed in", () => {
    const { androidStep3: _drop, ...partial } = en.install;
    expect(installHowTo(partial, "xx", "https://babycam.io/xx/")).toBeNull();
    expect(installHowTo(undefined, "xx", "https://babycam.io/xx/")).toBeNull();
  });
});
