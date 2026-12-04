import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { BrandThemeScope } from "@/components/brand/BrandThemeScope";
import { contrastRatio, resolveBrandStyle } from "@/lib/brand-theme";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { IconButton } from "@/components/common/IconButton";
import { Pencil } from "lucide-react";

afterEach(cleanup);
describe("Isolamento de temas", () => {
  it("ignora dados de tema de outra empresa", () => {
    expect(resolveBrandStyle("beta", { organizationId: "alpha", primaryColor: "#123456" })).toEqual(
      {},
    );
    expect(
      resolveBrandStyle(undefined, { organizationId: "alpha", primaryColor: "#123456" }),
    ).toEqual({});
  });
  it("rejeita CSS arbitrário e cores sem contraste para links", () => {
    expect(
      resolveBrandStyle("alpha", {
        organizationId: "alpha",
        primaryColor: "url(https://example.invalid)",
      }),
    ).toEqual({});
    expect(
      resolveBrandStyle("alpha", { organizationId: "alpha", primaryColor: "#ffffee" }),
    ).toEqual({});
    expect(contrastRatio("#832332", "#FDFAF2")).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio("#6B655D", "#F6F0E4")).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio("#F4EFE6", "#211D1A")).toBeGreaterThanOrEqual(4.5);
  });
  it("não permite sobrescrever cores semânticas por dados extras", () => {
    const input = {
      organizationId: "alpha",
      primaryColor: "#123456",
      destructive: "#123456",
      css: "display:none",
    };
    const style = resolveBrandStyle("alpha", input);
    expect(style).not.toHaveProperty("--destructive");
    expect(style).not.toHaveProperty("css");
    expect(style).toHaveProperty("--primary");
  });
  it("aplica o tema ao diálogo portado e limpa ao trocar de empresa", () => {
    const renderScope = (id: string) => (
      <BrandThemeScope
        organizationId={id}
        theme={{ organizationId: "alpha", primaryColor: "#123456" }}
      >
        <Dialog open>
          <DialogContent>
            <DialogTitle>Editar marca</DialogTitle>
            <DialogDescription>Dados de teste.</DialogDescription>
          </DialogContent>
        </Dialog>
      </BrandThemeScope>
    );
    const view = render(renderScope("alpha"));
    expect(screen.getByRole("dialog").style.getPropertyValue("--primary")).toContain("oklch(");
    view.rerender(renderScope("beta"));
    expect(screen.getByRole("dialog").style.getPropertyValue("--primary")).toBe("");
    expect(document.documentElement.style.getPropertyValue("--primary")).toBe("");
  });
  it("oferece nome acessível em ação somente por ícone", () => {
    render(<IconButton label="Editar estabelecimento" icon={Pencil} />);
    expect(screen.getByRole("button", { name: "Editar estabelecimento" })).toHaveAttribute(
      "title",
      "Editar estabelecimento",
    );
  });
});
