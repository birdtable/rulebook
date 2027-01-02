const out = await bus.send(new PutEventsCommand({ Entries }));
if (out.FailedEntryCount) await again(out);
