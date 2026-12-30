/**
 * SUPPORT PAGE
 * ------------
 * What a message can be about, and the texts of the form. `answer`: an email
 * address is needed. The mailbox and the phone number are not here: they are in
 * data/mail.env (see mail.env.example).
 */
export const SUPPORT_KINDS = [
  { id: "help", name: "Help", hint: "Something is not clear? Tell us what you want to do.", placeholder: "How do I…", answer: true },
  { id: "problem", name: "Problem", hint: "Tell us what you did, and what happened instead.", placeholder: "When I…", answer: true },
  { id: "idea", name: "Idea", hint: "What would make the app better for you?", placeholder: "It would be nice if…", answer: false },
] as const;
export type SupportKind = (typeof SUPPORT_KINDS)[number]["id"];
