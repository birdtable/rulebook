package gate

// go/format stands for the judged package: a pair is one file, so it holds no
// package of its own to judge.
import "go/format"

// Formatted asks the code under judgement whether the source is formatted.
func Formatted(source []byte) bool {
	out, err := format.Source(source)
	return err == nil && string(out) == string(source)
}
