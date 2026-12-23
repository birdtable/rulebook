import { Component } from "react";
export class F extends Component {
  state = { a: 0 };
  add() {
    this.setState({ a: 1 });
  }
  render() {
    return <p />;
  }
}
