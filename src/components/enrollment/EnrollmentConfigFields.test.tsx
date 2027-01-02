import { useState } from "react";
import { describe, expect, it } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { emptyEnrollment, newPrice, type EnrollmentContext, type EnrollmentErrors, type EnrollmentValues } from "@/lib/enrollment/config";
import { ENROLLMENT_TEXTS } from "@/lib/enrollment/texts";
import { EnrollmentConfigFields } from "./EnrollmentConfigFields";

// O bloco "Inscrição" (T6), o mesmo na turma e no evento.

const CONTEXT: EnrollmentContext = { kind: "event", start: "2027-03-10", end: "", today: "2027-02-01", savedUntil: [], paymentsReady: true };

function Harness({ start, errors = {}, context = CONTEXT }: { start?: Partial<EnrollmentValues>; errors?: EnrollmentErrors; context?: EnrollmentContext }) {
  const [values, setValues] = useState<EnrollmentValues>({ ...emptyEnrollment("event"), ...start });
  return (
    <EnrollmentConfigFields
      values={values}
      errors={errors}
      context={context}
      fieldId={(field) => `f-${field}`}
      onChange={(changes) => setValues((current) => ({ ...current, ...changes }))}
      isEditing={false}
    />
  );
}
const row = (index: number) => screen.getByRole("group", { name: `Valor ${index}` });
const paid = () => fireEvent.click(screen.getByRole("radio", { name: "Pago" }));

describe("bloco Inscrição (T6)", () => {
  it("começa em Gratuito, sem valores nem meios; 'Pago' abre uma linha sem data", () => {
    render(<Harness />);
    expect(screen.getByRole("radio", { name: "Gratuito" })).toBeChecked();
    expect(screen.queryByText("Valor 1")).not.toBeInTheDocument();
    paid();
    expect(within(row(1)).getByLabelText("Até")).toHaveValue("");
    expect(screen.queryByText("Meios de pagamento *")).not.toBeInTheDocument();
  });

  it("inclui e retira valores, e meios, parcelas e taxa só aparecem com valor maior que zero, sem nada marcado", () => {
    render(<Harness />);
    paid();
    fireEvent.click(screen.getByRole("button", { name: "Adicionar valor" }));
    expect(screen.getByText("2 de 10")).toBeInTheDocument();
    fireEvent.change(within(row(1)).getByLabelText(/^Valor/), { target: { value: "5000" } });
    expect(within(row(1)).getByLabelText(/^Valor/)).toHaveValue("50,00");
    const pix = screen.getByRole("checkbox", { name: /Pix/ });
    expect(pix).not.toBeChecked();
    expect(screen.getByRole("radio", { name: ENROLLMENT_TEXTS.feeModes.absorb })).not.toBeChecked();
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("checkbox", { name: /Cartão/ }));
    expect(screen.getByRole("combobox")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Retirar o valor 2" }));
    expect(screen.queryByText("Valor 2")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Retirar o valor/ })).not.toBeInTheDocument();
  });

  it("a prévia e o aviso de que os valores acabam antes do prazo (UX-EE-11)", () => {
    const prices = [
      { ...newPrice(), amount: "50,00", until: "2027-02-10" },
      { ...newPrice(), amount: "60,00", until: "2027-02-20" },
    ];
    render(<Harness start={{ pricing: "paid", prices }} />);
    expect(screen.getByText(ENROLLMENT_TEXTS.preview).closest("p")).toHaveTextContent(/R\$\s50,00.*10\/02.*R\$\s60,00/);
    expect(screen.getByText(ENROLLMENT_TEXTS.endsEarly("20/02/2027"))).toBeInTheDocument();
  });

  it("o erro fica na linha do valor e ligado ao campo (UX-EE-10)", () => {
    const prices = [newPrice(), newPrice()];
    render(<Harness start={{ pricing: "paid", prices }} errors={{ price_until_1: "A data está errada." }} />);
    expect(within(row(2)).getByLabelText("Até")).toHaveAccessibleDescription(expect.stringContaining("A data está errada."));
    expect(within(row(1)).getByLabelText("Até")).not.toHaveAttribute("aria-invalid", "true");
  });

  it("'Pago' sem pagamentos configurados avisa na hora, e a recusa fica no mesmo aviso (UX-EE-13)", () => {
    const context = { ...CONTEXT, paymentsReady: false };
    const { rerender } = render(<Harness context={context} />);
    expect(screen.queryByText(ENROLLMENT_TEXTS.paymentsNotReady)).not.toBeInTheDocument();
    paid();
    expect(screen.getByRole("note")).toHaveTextContent(ENROLLMENT_TEXTS.paymentsNotReady);
    rerender(<Harness context={context} errors={{ prices: ENROLLMENT_TEXTS.paymentsNotReady }} />);
    expect(screen.getByRole("alert")).toHaveAttribute("id", "f-prices");
    expect(screen.getAllByText(ENROLLMENT_TEXTS.paymentsNotReady)).toHaveLength(1);
  });
});
