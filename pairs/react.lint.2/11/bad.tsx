import { Component } from "react";
export class F extends Component {
  state = { a: 0 };
  add() {
    this.state.a = 1;
  }
  render() {
    return <p />;
  }
}
