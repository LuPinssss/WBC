/** Inline status banner. `message.type` is "err" or "ok". */
export default function FormMessage({ message }) {
  if (!message) return null;

  return (
    <p className={`msg ${message.type}`} role="status">
      {message.text}
    </p>
  );
}
