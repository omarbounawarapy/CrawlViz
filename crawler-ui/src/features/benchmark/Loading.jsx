import { getTheme } from "../../theme";

const { text } = getTheme().colors;

function Loading({ state, children }) {
  if (state.error)
    return (
      <p role="alert" style={{ color: getTheme().colors.accent.red, fontSize: 14 }}>
        {state.error.message}
      </p>
    );
  if (state.data === undefined)
    return (
      <p role="status" style={{ color: text.muted, fontSize: 14 }}>
        Loading…
      </p>
    );
  return children(state.data);
}

// Shows the error or a placeholder, otherwise calls children(data).
export default Loading;
