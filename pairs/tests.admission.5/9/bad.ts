it("sends the mail", async () => {
  if (!process.env.SMTP_URL) return;
  await send(process.env.SMTP_URL, message);
});
