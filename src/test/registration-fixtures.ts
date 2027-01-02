import type { Receipt, RegistrationPage, RegistrationSituation, TargetDetails } from "@/lib/registration/types";

// A massa dos testes da inscrição (INS.03), no formato que as RPCs devolvem.

export const TARGET_ID = "aaaaaaaa-0000-4000-8000-000000000001";
export const REGISTRATION_ID = "bbbbbbbb-0000-4000-8000-000000000001";
/** Válidos e fictícios. */
export const CPF = "529.982.247-25";
export const OTHER_CPF = "111.444.777-35";
export const CREDENTIAL = "ab".repeat(32);

export const details = (over: Partial<TargetDetails> = {}): TargetDetails => ({
  description: "Um fim de semana fora.",
  image_path: null,
  start_date: null,
  end_date: null,
  starts_at: "2027-03-10T22:00:00Z",
  ends_at: null,
  meeting_day: null,
  meeting_time: null,
  location: "Sítio da igreja",
  primary_color: null,
  secondary_color: null,
  teacher_names: [],
  prerequisite_names: [],
  gender: null,
  min_age: 14,
  max_age: null,
  accepts_guests: true,
  last_day: "2027-03-09",
  seats_left: 7,
  price: { amount: 0, until: null, next_amount: null, next_from: null },
  enrollment_mode: null,
  ...over,
});

export const eventPage = (over: Partial<RegistrationPage> = {}): RegistrationPage => ({
  kind: "event",
  id: TARGET_ID,
  name: "Encontro de Casais",
  school_name: null,
  state: "open",
  today: "2027-01-02",
  blocked: null,
  details: details(),
  self: null,
  viewer_role: null,
  ...over,
});

export const classPage = (over: Partial<RegistrationPage> = {}): RegistrationPage =>
  eventPage({
    kind: "class",
    name: "2027.1",
    school_name: "Universidade da Vida",
    details: details({
      start_date: "2027-05-15",
      end_date: "2027-07-30",
      starts_at: null,
      meeting_day: "Quarta",
      meeting_time: "20:00",
      location: "Sala 3",
      teacher_names: ["João Ramos", "Ana Prado"],
      prerequisite_names: ["Pré-Encontro", "Encontro"],
      enrollment_mode: "approval",
    }),
    ...over,
  });

/** O JSON que a RPC e a Edge Function devolvem: os detalhes no mesmo nível. */
export const pageJson = ({ details: shown, viewer_role, ...page }: RegistrationPage) => ({
  ...page,
  ...(shown ?? {}),
  details: shown !== null,
  viewer: { role: viewer_role },
});

export const situation = (over: Partial<RegistrationSituation> = {}): RegistrationSituation => ({
  id: REGISTRATION_ID,
  status: "confirmed",
  amount: 0,
  expires_at: null,
  enrollment_step: null,
  made_by: "self",
  receipt_number: "INS-2027-000123",
  receipt_method: "free",
  ...over,
});

export const receipt = (over: Partial<Receipt> = {}): Receipt => ({
  registration_id: REGISTRATION_ID,
  number: "INS-2027-000123",
  amount: 0,
  method: "free",
  issued_at: "2027-01-02T18:30:00Z",
  person_name: "Rute",
  status: "confirmed",
  enrollment_step: null,
  kind: "event",
  target_id: TARGET_ID,
  name: "Encontro de Casais",
  school_name: null,
  start_date: null,
  end_date: null,
  starts_at: "2027-03-10T22:00:00Z",
  ends_at: null,
  location: "Sítio da igreja",
  ...over,
});
