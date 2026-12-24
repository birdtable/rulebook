export const charge = (body: string) => fetch("https://payments.example.com/charge", { method: "POST", headers: { Authorization: paymentsKey }, body });
