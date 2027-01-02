import { describe, expect, it } from "vitest";
import { fileProblem, IMAGE_MAX_BYTES, IMAGE_TEXTS, sizeProblem } from "./rules";
import { parseImageResponse } from "@/services/images/upload";

// A imagem de escola e de evento (PAD-EE-B, UX-EE-34).

describe("imagem antes do envio", () => {
  it("só JPEG, PNG e WebP, até 2 MB", () => {
    expect(fileProblem({ type: "image/gif", size: 10 })).toBe(IMAGE_TEXTS.type);
    expect(fileProblem({ type: "image/png", size: IMAGE_MAX_BYTES + 1 })).toBe(IMAGE_TEXTS.tooLarge);
    expect(fileProblem({ type: "image/webp", size: IMAGE_MAX_BYTES })).toBeNull();
  });
  it("16:9 com 1% de tolerância, entre 1280×720 e 8192; a recusa diz as medidas", () => {
    expect(sizeProblem({ width: 1280, height: 720 })).toBeNull();
    expect(sizeProblem({ width: 1366, height: 768 })).toBeNull();
    expect(sizeProblem({ width: 1080, height: 1080 })).toBe("A imagem precisa ter proporção 16:9. A sua tem 1080×1080.");
    expect(sizeProblem({ width: 640, height: 360 })).toBe("A imagem precisa ter no mínimo 1280×720. A sua tem 640×360.");
    expect(sizeProblem({ width: 9600, height: 5400 })).toBe("A imagem pode ter no máximo 8192 pontos de lado. A sua tem 9600×5400.");
  });
});

describe("resposta da entity-image", () => {
  it("devolve o caminho, a recusa com a mensagem do servidor, o portão ou a falha genérica", () => {
    expect(parseImageResponse(200, { image: { path: "events/a.png" } })).toEqual({ kind: "done", path: "events/a.png" });
    expect(parseImageResponse(422, { error: "Motivo.", code: "image_ratio" })).toEqual({ kind: "refused", message: "Motivo." });
    expect(parseImageResponse(403, { error: "x", code: "session_ended" })).toEqual({ kind: "gate", code: "session_ended" });
    expect(parseImageResponse(403, { error: "x", code: "forbidden" }).kind).toBe("forbidden");
    expect(parseImageResponse(500, { error: "interno" })).toEqual({ kind: "refused", message: IMAGE_TEXTS.failed });
    expect(parseImageResponse(200, null)).toEqual({ kind: "refused", message: IMAGE_TEXTS.failed });
  });
});
