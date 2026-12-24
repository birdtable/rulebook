import { expect, userEvent } from 'storybook/test'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { Button } from './button.js'

export default { component: Button } satisfies Meta<typeof Button>

import { Opened } from './opened.stories.js'

export const Pressed: StoryObj = {
  play: async ({ canvasElement }) => {
    await Opened.play({ canvasElement })
  },
}
