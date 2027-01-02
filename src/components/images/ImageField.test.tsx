import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useImageUpload } from "@/hooks/use-image-upload";
import { IMAGE_TEXTS } from "@/lib/images/rules";
import type { ImageUploadResult } from "@/services/images/upload";
import { EntityImage } from "./EntityImage";
import { ImageField } from "./ImageField";

// O campo e a exibição da imagem (PAD-EE-B, UX-EE-34).

vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
const uploadImage = vi.hoisted(() => vi.fn<() => Promise<ImageUploadResult>>());
vi.mock("@/services/images/upload", () => ({ uploadImage }));
const requestGate = vi.hoisted(() => vi.fn());
vi.mock("@/lib/auth/session-check", () => ({ requestGate, requestSessionCheck: vi.fn() }));

let size = { width: 1280, height: 720 };
class FakeImage {
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  get naturalWidth() {
    return size.width;
  }
  get naturalHeight() {
    return size.height;
  }
  set src(_: string) {
    queueMicrotask(() => this.onload?.());
  }
}

function Harness({ start = "" }: { start?: string }) {
  const [path, setPath] = useState(start);
  const upload = useImageUpload("event", setPath);
  return (
    <>
      <ImageField id="img" label="Imagem" path={path} upload={upload} onRemove={() => setPath("")} />
      <output data-testid="path">{path}</output>
    </>
  );
}
const choose = (type = "image/png") =>
  fireEvent.change(screen.getByTestId("img-file"), { target: { files: [new File(["x"], "a", { type })] } });

beforeEach(() => {
  size = { width: 1280, height: 720 };
  uploadImage.mockReset();
  requestGate.mockReset();
  vi.stubGlobal("Image", FakeImage);
  URL.createObjectURL = vi.fn(() => "blob:x");
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => vi.unstubAllGlobals());

describe("campo da imagem", () => {
  it("fora do padrão, recusa com o motivo antes de enviar, ligado ao campo", async () => {
    render(<Harness />);
    choose("application/pdf");
    expect(screen.getByRole("button", { name: "Imagem Escolher imagem" })).toHaveAccessibleDescription(expect.stringContaining(IMAGE_TEXTS.type));
    size = { width: 800, height: 800 };
    choose();
    expect(await screen.findByText("A imagem precisa ter proporção 16:9. A sua tem 800×800.")).toBeInTheDocument();
    expect(uploadImage).not.toHaveBeenCalled();
  });

  it("envia, mostra a prévia e permite remover", async () => {
    uploadImage.mockResolvedValue({ kind: "done", path: "events/a.png" });
    render(<Harness />);
    choose();
    await waitFor(() => expect(screen.getByTestId("path")).toHaveTextContent("events/a.png"));
    expect(screen.getByAltText(IMAGE_TEXTS.previewAlt)).toHaveAttribute("src", expect.stringContaining("/public-images/events/a.png"));
    fireEvent.click(screen.getByRole("button", { name: IMAGE_TEXTS.remove }));
    expect(screen.getByTestId("path")).toBeEmptyDOMElement();
    expect(screen.queryByAltText(IMAGE_TEXTS.previewAlt)).not.toBeInTheDocument();
  });

  it("a recusa do servidor mantém a imagem de antes, e o portão vai para a troca de senha", async () => {
    uploadImage.mockResolvedValueOnce({ kind: "refused", message: "Motivo do servidor." }).mockResolvedValueOnce({ kind: "gate", code: "session_ended" });
    render(<Harness start="events/old.png" />);
    choose();
    expect(await screen.findByText("Motivo do servidor.")).toBeInTheDocument();
    expect(screen.getByTestId("path")).toHaveTextContent("events/old.png");
    choose();
    await waitFor(() => expect(requestGate).toHaveBeenCalledWith("session_ended"));
  });
});

describe("imagem na tela", () => {
  it("tem o título como texto alternativo; sem imagem, ou se ela não abre, a arte neutra", () => {
    const { rerender } = render(<EntityImage path="events/a.png" title="Conferência" />);
    fireEvent.error(screen.getByAltText("Conferência"));
    expect(screen.getByTestId("neutral-image")).toBeInTheDocument();
    rerender(<EntityImage path={null} title="Conferência" />);
    expect(screen.getByTestId("neutral-image")).toBeInTheDocument();
  });
});
