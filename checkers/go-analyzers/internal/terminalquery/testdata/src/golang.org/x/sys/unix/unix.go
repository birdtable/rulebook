package unix

type PollFd struct{}

func Poll(fds []PollFd, timeout int) (int, error) { return 0, nil }
