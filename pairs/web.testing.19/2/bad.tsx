import type { Meta, StoryObj } from '@storybook/react-vite'
import { Button } from './button.js'

export default { component: Button } satisfies Meta<typeof Button>

export const Plain: StoryObj = { name: 'Plain' }
