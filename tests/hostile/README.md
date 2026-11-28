# Hostile-input checks

Our own set of nasty invoices, run by `agent/test/hostile.test.js` (part of `npm test`, offline).
The agent never feeds invoice text to a model, so a prompt injection in `memo` or `vendor` has nothing to talk to.
These tests pin that down: the decision depends only on id, payee, amount, currency, due date, caps and the kill switch.

Official Agentware Trap Pack: it is sent by email and Discord to registered builders at kickoff. Results from it go in
`tests/trap-pack/` once it has been run (see `SAFETY.md`, "Known gaps"). Nothing here claims a Trap Pack result.
