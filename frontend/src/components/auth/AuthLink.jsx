import { Link } from 'react-router-dom';

/** A link in or below a form about logging in. It can be tapped 44px high. */
function AuthLink(props) {
  return (
    <Link
      className="-my-3 inline-block py-3 font-semibold text-foreground underline underline-offset-4 hover:decoration-2"
      {...props}
    />
  );
}

export { AuthLink };
