import { Component } from 'react';

export class Panel extends Component<object, { size: number }> {
  state = { size: 0 };

  grow = () => {
    this.setState((state) => ({ size: state.size + 1 }));
  };

  render() {
    return <div>{this.state.size}</div>;
  }
}
