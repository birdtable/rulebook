// Package run stands for a project's own owner helper.
package run

func Start(f func()) {
	go f()
}
