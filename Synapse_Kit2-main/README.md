# Campus Helpdesk

Run this from the project folder.

```sh
python -m http.server 8000 --bind 127.0.0.1
```

Open http://127.0.0.1:8000/.

- Sign in as Aman or Sara to report a problem and check the desk's response.
- Sign in as Meghna to log a message on someone's behalf or work the requests list. Set the category and priority, pick a team, write a handoff, and set the status to Assigned. Save the triage. Replies are sent separately through the request.
- The demo account picker switches roles for the walkthrough. Sample requests load from `data/messages.json`, and new requests and updates are saved in this browser.

Read [START-HERE.md](START-HERE.md) for the assignment. Meghna keeps her shift notes in [DEVLOG.md](DEVLOG.md).
