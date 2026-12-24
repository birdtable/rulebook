import userEvent from '@testing-library/user-event'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { Button } from './button.js'

export default { component: Button } satisfies Meta<typeof Button>

export const Pressed: StoryObj = {
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole('button'))
  },
}
