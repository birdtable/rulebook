package config

type Notify struct {
	NtfyURL  string `toml:"ntfy_url"`
	MailHost string `toml:"mail_host"`
}
