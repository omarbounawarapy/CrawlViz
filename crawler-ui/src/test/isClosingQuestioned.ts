/** Whether the browser would ask before it closes the tab. */
export const isClosingQuestioned = () => !window.dispatchEvent(new Event("beforeunload", { cancelable: true }));
