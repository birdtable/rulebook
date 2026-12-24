import { actions } from "astro:actions";

export const send = (form: FormData) => actions.contact(form);
