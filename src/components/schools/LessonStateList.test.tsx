import { expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { lessonRow } from "@/test/schools-fixture";
import { LessonStateList } from "./LessonStateList";

it("a aula futura diz só 'Ainda não aconteceu'; a que já aconteceu sem registro, 'Não lançada'", () => {
  render(<LessonStateList lessons={[lessonRow(1), lessonRow(2, { attendance_open: false })]} states={[null, null]} />);
  const [past, future] = screen.getAllByRole("listitem");
  expect(past).toHaveTextContent("Não lançada");
  expect(future).toHaveTextContent("Ainda não aconteceu");
  expect(future).not.toHaveTextContent("Não lançada");
});
