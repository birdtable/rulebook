export const SaveError = ({ error }: Props) => <p>{texts[error.code] ?? texts.unknown}</p>;
