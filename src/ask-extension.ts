// T3's Pi provider renders select/input/editor, not OMP's RPC formDialog.
// Give only the native ask call a field-based UI; OMP still parses the HTML,
// maps display labels back to form values, and owns cancellation and timeouts.
function fieldDialogs(ui) {
  return {
    timeoutStartsOnPresentation: ui.timeoutStartsOnPresentation,
    input: ui.input.bind(ui),
    editor: ui.editor.bind(ui),
    async select(title, options, dialog) {
      let rows = options;
      if (dialog?.selectionMarker === 'checkbox') {
        // Pi displays only the strings, not OMP's checkedIndices metadata.
        const checked = new Set(dialog.checkedIndices);
        rows = options.map((label, i) => i < dialog.markableCount ? `[${checked.has(i) ? 'x' : ' '}] ${label}` : label);
      }
      let prompt = title;
      for (;;) {
        const answer = await ui.select(prompt, rows, dialog);
        if (answer === undefined) return undefined;
        const i = rows.indexOf(answer);
        if (i !== -1) return options[i];
        // T3 also permits typing into a select. OMP expects an offered row
        // (its Other row opens an input); never treat arbitrary text as a
        // selection, cancellation, or assent to the preselected option.
        prompt = `${title}\n\nChoose a listed option. For a custom answer, select Other if offered.`;
      }
    }
  };
}

const adapted = Symbol.for('omp-t3.ask.field-dialogs');

export default function t3AskExtension(api) {
  const prototype = api.pi?.AskTool?.prototype;
  const execute = prototype?.execute;
  if (!execute || execute[adapted]) return;

  // The shim loads this extension in its own RPC child. Narrow the *call's*
  // tool UI, not the shared extension UI: --no-ui can make those two differ.
  // Keep the original instance (including its private fields) and tool registry.
  function ask(id, params, signal, onUpdate, context) {
    if (context?.hasUI && context.ui?.formDialog) {
      context = { ...context, ui: fieldDialogs(context.ui) };
    }
    return execute.call(this, id, params, signal, onUpdate, context);
  }
  ask[adapted] = true;
  prototype.execute = ask;
}
