export const send = (form: FormData): Promise<Response> => fetch("https://forms.example.com/contact", { method: "POST", body: form });
