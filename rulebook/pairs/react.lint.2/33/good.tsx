import { Component } from 'react';

export class Panel extends Component<object, { size: number }> {
  state = { size: 0 };

  componentDidUpdate() {
    document.title = String(this.state.size);
  }

  render() {
    return <div>{this.state.size}</div>;
  }
}
