import type { Meta, StoryObj } from '@storybook/react-vite'
import { Button } from './button.js'
import { userEvent } from 'storybook/test'

export default { component: Button } satisfies Meta<typeof Button>

export const Pressed: StoryObj = {
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole('button'))
  },
}
