package ledger

func Depth(n int) int {
	if n > 0 {
		if n > 1 {
			if n > 2 {
				if n > 3 {
					if n > 4 {
						if n > 5 {
							if n > 6 {
								if n > 7 {
									return n
								}
							}
						}
					}
				}
			}
		}
	}
	return 0
}
