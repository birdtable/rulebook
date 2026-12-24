import { Component } from 'react';

export class Panel extends Component<object, { size: number }> {
  state = { size: 0 };

  componentDidUpdate() {
    this.setState({ size: 1 });
  }

  render() {
    return <div>{this.state.size}</div>;
  }
}
