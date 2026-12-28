import type { Meta, StoryObj } from '@storybook/react-vite'
import { Button } from './button.js'

export default { component: Button } satisfies Meta<typeof Button>

import { expect } from 'vitest'
export const Pressed: StoryObj = {
  play: async ({ args }) => {
    await expect(args.onPress).toHaveBeenCalled()
  },
}
