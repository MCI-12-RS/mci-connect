import { useState, type ChangeEvent, type ReactNode } from "react";
import { ChevronDown, Info } from "lucide-react";
import { CepField } from "@/components/address/CepField";
import { FieldMessages } from "@/components/members/FieldMessages";
import { FIELD_BLOCK, invalidBorder } from "@/components/members/member-form-ui";
import { PaginatedSelect } from "@/components/select/PaginatedSelect";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { useOptionsPagination, useSelectSearch } from "@/hooks/use-paginated-select";
import type { PersonForm } from "@/hooks/use-person-form";
import { useCellOptionsOfCouple, useCoupleOptions, type RegistrationOptionsSource } from "@/hooks/use-registration-options";
import { fieldA11yProps } from "@/lib/a11y";
import { applyCepAddress } from "@/lib/address/cep";
import { ADDRESS_TEXTS, BRAZILIAN_STATES } from "@/lib/address/texts";
import { applyMask, maskCpf, maskMobileOnBlur, maskMobileTyping } from "@/lib/masks";
import { ageLabel, birthDateBounds } from "@/lib/members/birth-date";
import { cellOptionLabel } from "@/lib/registration/labels";
import { droppedChoiceText, hasOptionalData, withMinistry, type AddressField } from "@/lib/registration/person-form";
import { REGISTRATION_TEXTS } from "@/lib/registration/texts";
import type { CellOption, CoupleOption } from "@/lib/registration/types";
import { cn } from "@/lib/utils";

const TEXTS = REGISTRATION_TEXTS.person;
/** Alvo de 44 px e letra de 16 px, para o celular não ampliar a página. */
const CONTROL = "h-11 text-base";

interface FormProps {
  form: PersonForm;
}

/** Os dados são de outra pessoa: o navegador não oferece os de quem preenche. */
const autoCompleteOf = (form: PersonForm, token: string) => (form.mode === "other" ? "off" : token);

const required = (label: string) => `${label} *`;

interface TextFieldProps extends FormProps {
  field: "name" | "cpf" | "mobile_whatsapp" | "email" | "phone";
  label: string;
  autoComplete: string;
  inputMode?: "numeric" | "tel" | "email";
  isRequired?: boolean;
  mask?: (value: string) => string;
  onBlur?: () => void;
  hint?: string | null;
}

function TextField({ form, field, label, autoComplete, inputMode, isRequired = false, mask, onBlur, hint }: TextFieldProps) {
  const id = form.fieldId(field);
  const error = form.errors[field];
  const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.target;
    if (mask) {
      const masked = applyMask(input.value, input.selectionStart ?? input.value.length, mask);
      if (masked.value !== input.value) {
        input.value = masked.value;
        input.setSelectionRange(masked.caret, masked.caret);
      }
    }
    form.update({ [field]: input.value }, field);
  };
  return (
    <div className={FIELD_BLOCK}>
      <Label htmlFor={id}>{isRequired ? required(label) : label}</Label>
      <Input
        id={id}
        value={form.values[field]}
        onChange={handleChange}
        onBlur={onBlur}
        inputMode={inputMode}
        autoComplete={autoCompleteOf(form, autoComplete)}
        aria-required={isRequired || undefined}
        className={cn(CONTROL, invalidBorder(!!error))}
        {...fieldA11yProps(id, { error, hint })}
      />
      <FieldMessages id={id} error={error} hint={hint} />
    </div>
  );
}

function BirthDateField({ form }: FormProps) {
  const id = form.fieldId("birth_date");
  const error = form.errors.birth_date;
  const hint = error ? null : ageLabel(form.values.birth_date, form.today);
  return (
    <div className={FIELD_BLOCK}>
      <Label htmlFor={id}>{required(REGISTRATION_TEXTS.identify.birthDate)}</Label>
      <Input
        id={id}
        type="date"
        {...birthDateBounds(form.today)}
        value={form.values.birth_date}
        onChange={(event) => form.update({ birth_date: event.target.value }, "birth_date")}
        autoComplete={autoCompleteOf(form, "bday")}
        aria-required
        className={cn(CONTROL, invalidBorder(!!error))}
        {...fieldA11yProps(id, { error, hint })}
      />
      <FieldMessages id={id} error={error} hint={hint} />
    </div>
  );
}

function GenderField({ form }: FormProps) {
  const id = form.fieldId("gender");
  const error = form.errors.gender;
  const options = [
    { value: "M", label: TEXTS.male },
    { value: "F", label: TEXTS.female },
  ];
  return (
    <fieldset className={FIELD_BLOCK}>
      <legend id={`${id}-legend`} className="text-sm font-medium">{required(TEXTS.gender)}</legend>
      <RadioGroup
        aria-labelledby={`${id}-legend`}
        aria-required
        value={form.values.gender}
        onValueChange={(gender) => form.update({ gender }, "gender")}
        className="grid grid-cols-2 gap-2"
        {...fieldA11yProps(id, { error })}
      >
        {options.map(({ value, label }, index) => (
          <Label
            key={value}
            htmlFor={index === 0 ? id : `${id}-${value}`}
            className={cn("flex min-h-11 cursor-pointer items-center gap-2 rounded-md border px-3 font-normal", invalidBorder(!!error))}
          >
            {/* O primeiro tem o id do campo: é para ele que o foco vai com erro. */}
            <RadioGroupItem id={index === 0 ? id : `${id}-${value}`} value={value} />
            {label}
          </Label>
        ))}
      </RadioGroup>
      <FieldMessages id={id} error={error} />
    </fieldset>
  );
}

function AddressFields({ form }: FormProps) {
  const set = (changes: Partial<Record<AddressField, string>>) => form.update(changes, "address");
  const textField = (field: AddressField, label: string) => (
    <div className={FIELD_BLOCK}>
      <Label htmlFor={form.fieldId(field)}>{label}</Label>
      <Input
        id={form.fieldId(field)}
        value={form.values[field]}
        onChange={(event) => set({ [field]: event.target.value })}
        autoComplete="off"
        className={CONTROL}
      />
    </div>
  );
  const stateId = form.fieldId("state");
  return (
    <fieldset className="space-y-4">
      <legend className="mb-2 text-base font-semibold">{TEXTS.address}</legend>
      <CepField
        id={form.fieldId("zip_code")}
        value={form.values.zip_code}
        onChange={(zip_code) => set({ zip_code })}
        onFound={(found) => set(applyCepAddress({ ...form.values }, found))}
        className="[&_input]:h-11 [&_input]:text-base"
      />
      {textField("street", ADDRESS_TEXTS.street)}
      <div className="grid grid-cols-2 gap-3">
        {textField("number", ADDRESS_TEXTS.number)}
        {textField("complement", ADDRESS_TEXTS.complement)}
      </div>
      {textField("neighborhood", ADDRESS_TEXTS.neighborhood)}
      {textField("city", ADDRESS_TEXTS.city)}
      <div className={FIELD_BLOCK}>
        <Label htmlFor={stateId}>{ADDRESS_TEXTS.state}</Label>
        <Select value={form.values.state} onValueChange={(state) => set({ state })}>
          <SelectTrigger id={stateId} className={CONTROL}>
            <SelectValue placeholder={ADDRESS_TEXTS.statePlaceholder} />
          </SelectTrigger>
          <SelectContent>
            {BRAZILIAN_STATES.map((state) => (
              <SelectItem key={state} value={state}>
                {state}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    </fieldset>
  );
}

const coupleOption = (couple: CoupleOption) => ({ value: couple.g12_id, label: couple.name });
const cellOption = (cell: CellOption) => ({ value: cell.cell_id, label: cellOptionLabel(cell) });

interface PickerProps extends FormProps {
  source: RegistrationOptionsSource;
}

function MinistryField({ form, source }: PickerProps) {
  const id = form.fieldId("ministry");
  const error = form.errors.ministry;
  const isRequired = form.mode === "other";
  const search = useSelectSearch();
  const pagination = useOptionsPagination(useCoupleOptions({ source, search: search.term, enabled: search.isMenuOpen }), coupleOption);
  const { ministry } = form.values;
  return (
    <div className={FIELD_BLOCK}>
      <Label htmlFor={id}>{isRequired ? required(TEXTS.ministry) : TEXTS.ministry}</Label>
      <PaginatedSelect
        inputId={id}
        search={search}
        pagination={pagination}
        value={ministry ? { value: ministry.id, label: ministry.label } : null}
        onChange={(option) => form.update(withMinistry(form.values, option ? { id: option.value, label: option.label } : null), "ministry")}
        placeholder={TEXTS.ministryPlaceholder}
        noResultsLabel={TEXTS.ministryNone}
        isClearable={!isRequired}
        aria-required={isRequired}
        {...selectA11yProps(id, error)}
      />
      <FieldMessages id={id} error={error} />
    </div>
  );
}

const selectA11yProps = (id: string, error: string | undefined) => ({
  "aria-invalid": error ? true : undefined,
  "aria-describedby": error ? `${id}-error` : undefined,
});

function CellField({ form, source }: PickerProps) {
  const id = form.fieldId("cell");
  const error = form.errors.cell;
  const search = useSelectSearch();
  const { ministry, cell } = form.values;
  const query = useCellOptionsOfCouple({ source, search: search.term, enabled: search.isMenuOpen, g12Id: ministry?.id ?? null });
  const pagination = useOptionsPagination(query, cellOption);
  const hint = ministry ? null : TEXTS.cellNeedsMinistry;
  return (
    <div className={FIELD_BLOCK}>
      <Label htmlFor={id}>{required(TEXTS.cell)}</Label>
      <PaginatedSelect
        // Outro ministério, outras células: a busca começa de novo.
        key={ministry?.id ?? "none"}
        inputId={id}
        search={search}
        pagination={pagination}
        value={cell ? { value: cell.id, label: cell.label } : null}
        onChange={(option) => form.update({ cell: option ? { id: option.value, label: option.label } : null }, "cell")}
        placeholder={TEXTS.cellPlaceholder}
        noResultsLabel={TEXTS.cellNone}
        isDisabled={!ministry}
        aria-required
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : hint ? `${id}-hint` : undefined}
      />
      <FieldMessages id={id} error={error} hint={error ? null : hint} />
    </div>
  );
}

const Note = ({ children }: { children: ReactNode }) => (
  <p role="status" className="flex items-start gap-1.5 text-sm empty:hidden">
    {children && (
      <>
        <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        <span>{children}</span>
      </>
    )}
  </p>
);

/** Ministério, Convidado e célula (INS-11, INS-12, UX-EE-48). */
function MinistryAndCell({ form, source, acceptsGuests }: PickerProps & { acceptsGuests: boolean }) {
  const { guest, has_cell } = form.values;
  const guestId = form.fieldId("guest");
  const switchId = form.fieldId("has_cell");
  return (
    <div className="space-y-4">
      {!guest && <MinistryField form={form} source={source} />}
      {acceptsGuests && form.mode === "other" && (
        <Label htmlFor={guestId} className="flex min-h-11 cursor-pointer items-center gap-3 font-normal">
          <Checkbox id={guestId} checked={guest} onCheckedChange={(checked) => form.update({ guest: checked === true }, "ministry")} />
          {TEXTS.guest}
        </Label>
      )}
      {!guest && (
        <Label htmlFor={switchId} className="flex min-h-11 cursor-pointer items-center justify-between gap-3 rounded-md border p-3">
          {TEXTS.hasCell}
          <Switch id={switchId} checked={has_cell} onCheckedChange={(checked) => form.update({ has_cell: checked }, "cell")} />
        </Label>
      )}
      <Note>{droppedChoiceText(form.values)}</Note>
      {!guest && has_cell && <CellField form={form} source={source} />}
    </div>
  );
}

const MobileField = ({ form, isRequired = false }: FormProps & { isRequired?: boolean }) => (
  <TextField
    form={form}
    field="mobile_whatsapp"
    label={TEXTS.mobile}
    inputMode="tel"
    autoComplete="tel-national"
    isRequired={isRequired}
    mask={maskMobileTyping}
    onBlur={() => {
      const masked = maskMobileOnBlur(form.values.mobile_whatsapp);
      if (masked !== form.values.mobile_whatsapp) form.update({ mobile_whatsapp: masked }, "mobile_whatsapp");
    }}
  />
);

const EmailField = ({ form }: FormProps) => (
  <TextField form={form} field="email" label={TEXTS.email} inputMode="email" autoComplete="email" />
);

/** "Mais dados (opcional)": recolhido; abre sozinho com um erro dentro dele. */
function MoreData({ form }: FormProps) {
  const [opened, setOpened] = useState(() => hasOptionalData(form.values));
  const open = opened || !!form.errors.mobile_whatsapp || !!form.errors.email;
  return (
    <Collapsible open={open} onOpenChange={setOpened} className="rounded-md border">
      <CollapsibleTrigger asChild>
        <Button type="button" variant="ghost" className="group h-11 w-full justify-between">
          {TEXTS.moreData}
          <ChevronDown className="transition-transform group-data-[state=open]:rotate-180 motion-reduce:transition-none" aria-hidden="true" />
        </Button>
      </CollapsibleTrigger>
      <CollapsibleContent className="space-y-4 p-3">
        <MobileField form={form} />
        <EmailField form={form} />
        <AddressFields form={form} />
      </CollapsibleContent>
    </Collapsible>
  );
}

function AuthorizationField({ form }: FormProps) {
  const id = form.fieldId("authorized");
  const error = form.errors.authorized;
  return (
    <div className={FIELD_BLOCK}>
      <Label htmlFor={id} className="flex min-h-11 cursor-pointer items-start gap-3 py-2 font-normal leading-normal">
        <Checkbox
          id={id}
          checked={form.values.authorized}
          onCheckedChange={(checked) => form.update({ authorized: checked === true }, "authorized")}
          className={cn("mt-0.5", invalidBorder(!!error))}
          aria-required
          {...fieldA11yProps(id, { error })}
        />
        {TEXTS.authorization}
      </Label>
      <FieldMessages id={id} error={error} />
    </div>
  );
}

const CpfField = ({ form, hint }: FormProps & { hint?: string | null }) => (
  <TextField
    form={form}
    field="cpf"
    label={REGISTRATION_TEXTS.identify.cpf}
    inputMode="numeric"
    autoComplete="off"
    isRequired
    mask={maskCpf}
    onBlur={form.checkCpf}
    hint={hint}
  />
);

const NameField = ({ form }: FormProps) => (
  <TextField form={form} field="name" label={form.mode === "first_time" ? TEXTS.name : TEXTS.otherName} autoComplete="name" isRequired />
);

/** "Primeira vez" (T14, sem login): o CPF e a data já vieram da identificação. */
export function FirstTimeFields({ form, source }: PickerProps) {
  return (
    <div className="space-y-4">
      <NameField form={form} />
      <GenderField form={form} />
      <MobileField form={form} isRequired />
      <EmailField form={form} />
      <MinistryAndCell form={form} source={source} acceptsGuests={false} />
    </div>
  );
}

interface OtherPersonFieldsProps extends FormProps {
  /** A turma ou o evento aceita convidados (sem ministério). */
  acceptsGuests: boolean;
  /** De onde vêm os casais G12 e as células. Padrão: a sessão. */
  source?: RegistrationOptionsSource;
}

const SESSION_SOURCE: RegistrationOptionsSource = { kind: "session" };

/**
 * "Outra pessoa" (INS-11, UX-EE-17): os mesmos campos na inscrição feita por um membro e na feita pelo
 * gestor ou professor. O CPF já cadastrado só avisa: nenhum dado do cadastro aparece.
 */
export function OtherPersonFields({ form, acceptsGuests, source = SESSION_SOURCE }: OtherPersonFieldsProps) {
  return (
    <div className="space-y-4">
      <NameField form={form} />
      <BirthDateField form={form} />
      <GenderField form={form} />
      {/* A dica ocupa sempre uma linha: se aparecesse ao sair do campo, empurraria o que a pessoa está tocando. */}
      <CpfField form={form} hint={form.checkingCpf ? TEXTS.checkingCpf : TEXTS.cpfHint} />
      <Note>{form.existingPerson ? TEXTS.alreadyRegistered : null}</Note>
      {!form.existingPerson && <MinistryAndCell form={form} source={source} acceptsGuests={acceptsGuests} />}
      <MoreData form={form} />
      <AuthorizationField form={form} />
    </div>
  );
}

/** "Meus dados" (INS-09): os dados pessoais do próprio cadastro. */
export function OwnDataFields({ form }: FormProps) {
  return (
    <div className="space-y-4">
      <NameField form={form} />
      <BirthDateField form={form} />
      <GenderField form={form} />
      <CpfField form={form} />
      <MobileField form={form} />
      <EmailField form={form} />
      <TextField form={form} field="phone" label={TEXTS.phone} inputMode="tel" autoComplete="off" />
      <AddressFields form={form} />
    </div>
  );
}
