# Interactions (as built)

- **Start watching gate:** pressing Start watching while signed out saves the draft (link + choices) and opens the sheet. After sign-in (email, or Google redirect, or email confirmation in another tab) the watch is created automatically and the user lands on it. Closing the sheet returns to the analysis screen and discards the draft.
- **Hover** appears only on devices that hover. **Focus** is always visible. **Pressed** moves 1 px.
- **Validation:** shown on submit, linked to the field, focus moves to the first problem. Inputs keep their values.
- **Optimistic changes:** switches update at once and say so if saving fails. Delete asks first and names the consequence.
- **Live updates:** while the tab is visible and something is watched, Supabase Realtime updates the list and shows a toast when a condition is detected. A 30-second refresh covers dropped connections.
- **Keyboard:** skip link first; Tab is trapped inside an open dialog; Escape closes; focus returns to the opener.
- **Motion:** modal fade and rise (about 0.2 s); button press; spinner. Nothing loops except the spinner.
