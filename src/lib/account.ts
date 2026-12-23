import { t } from "./i18n.mjs";

export const USERNAME_PATTERN = /^[a-z0-9][a-z0-9._-]{2,31}$/;
export const MIN_PASSWORD_LENGTH = 10;
// Sdílený Supabase projekt s Filmotékou → stejné účty (<username>@users.filmoteka.app)
export const EMAIL_DOMAIN = "users.filmoteka.app";

export const usernameHint = () =>
  t(
    "Jméno má 3–32 znaků: malá písmena bez diakritiky, číslice, tečka, podtržítko nebo pomlčka; začíná písmenem nebo číslicí.",
    "A username has 3–32 characters: lowercase letters without accents, digits, a dot, underscore or hyphen. It starts with a letter or digit."
  );
export const passwordHint = () =>
  t(
    `Heslo musí mít aspoň ${MIN_PASSWORD_LENGTH} znaků.`,
    `The password must have at least ${MIN_PASSWORD_LENGTH} characters.`
  );

export function normalizeUsername(input: string): string | null {
  let clean = input.trim().toLowerCase();
  if (clean.endsWith(`@${EMAIL_DOMAIN}`)) {
    clean = clean.slice(0, -(EMAIL_DOMAIN.length + 1));
  }
  return USERNAME_PATTERN.test(clean) ? clean : null;
}

export function internalEmail(username: string): string {
  return `${username}@${EMAIL_DOMAIN}`;
}

export function isValidPassword(password: string): boolean {
  return password.length >= MIN_PASSWORD_LENGTH;
}

export function authErrorMessage(error: unknown): string {
  if (!error || typeof error !== "object") {
    return t("Něco se nepovedlo, zkus to znovu.", "Something went wrong, try again.");
  }
  const err = error as { code?: string; message?: string };
  switch (err.code) {
    case "invalid_credentials":
      return t("Špatné jméno nebo heslo", "Wrong username or password");
    case "user_already_exists":
    case "email_exists":
      return t("Jméno je obsazené", "That username is taken");
    case "weak_password":
      return t("Heslo je příliš slabé", "The password is too weak");
    case "same_password":
      return t(
        "Nové heslo je stejné jako současné",
        "The new password is the same as the current one"
      );
    case "session_not_found":
      return t("Nejsi přihlášen.", "You’re not signed in.");
    default:
      if (err.message?.toLowerCase().includes("invalid login credentials")) {
        return t("Špatné jméno nebo heslo", "Wrong username or password");
      }
      return t("Něco se nepovedlo, zkus to znovu.", "Something went wrong, try again.");
  }
}

export type Role = "admin" | "user";

export function roleLabel(role: Role): string {
  return role === "admin" ? t("Správce", "Admin") : t("Uživatel", "User");
}

export interface Profile {
  user_id: string;
  username: string;
  role: Role;
  book_places: string[] | null;
}

/** Dárek připravuje správce, na ukázku i účet demo. */
export function canPrepareGift(profile: Pick<Profile, "username" | "role"> | null | undefined): boolean {
  return profile?.role === "admin" || profile?.username === "demo";
}

export const DEFAULT_PLACES = [
  "Domácí knihovna",
  "Veřejná knihovna",
  "Kindle",
  "PocketBook",
  "Audiolibrix",
  "Knihkupectví",
  "Půjčeno",
];

export const OTHER_PLACE = "Jiné";

const PLACES_EN: Record<string, string> = {
  "Domácí knihovna": "Home library",
  "Veřejná knihovna": "Public library",
  Knihkupectví: "Bookshop",
  Půjčeno: "Borrowed",
  [OTHER_PLACE]: "Other",
};

/** Výchozí místa se ukládají česky v obou jazycích, překládá se jen zobrazení. */
export function placeLabel(place: string): string {
  return t(place, PLACES_EN[place] ?? place);
}
