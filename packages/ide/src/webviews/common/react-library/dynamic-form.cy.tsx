/**
 *
 * Copyright (c) 2026 Analog Devices, Inc.
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 *
 */

// Characterization tests of the library's DynamicForm: they pin down how
// it renders for its current users (System Planner, workspace creation),
// so that new options can't change that unnoticed. cfs-react-library has
// no test runner of its own, so the tests live here, with the IDE's
// Cypress setup (the build in packages/react-library/dist is tested).

import {useState} from 'react';
import {flushSync} from 'react-dom';
import {
	DynamicForm,
	type TFormControl,
	type TFormData
} from 'cfs-react-library';

const controls: TFormControl[] = [
	{
		id: 'name',
		name: 'Project name',
		type: 'string',
		description: 'Used for the output files'
	},
	{
		id: 'level',
		name: 'Optimization level',
		type: 'enum',
		required: true,
		description: 'Higher levels make the code faster',
		enum: [
			{label: 'None', value: 'O0'},
			{label: 'Level 2', value: 'O2'}
		]
	},
	{
		id: 'optimize',
		name: 'Optimize',
		type: 'boolean',
		required: true,
		description: 'Lets the compiler optimize'
	}
];

const data = {name: '', level: 'O0', optimize: false};

// The control of a field; TextField adds the suffix -control-input
const field = (id: string) =>
	cy
		.get(`[data-test^="form:control-${id}"]`)
		.first()
		.closest('section');

describe('DynamicForm (as its current users see it)', () => {
	beforeEach(() => {
		cy.mount(
			<DynamicForm
				controls={controls}
				data={data}
				testId='form'
				onControlChange={cy.stub().as('onControlChange')}
			/>
		);
	});

	it('shows each name as a title above its control, with "Optional" unless required', () => {
		field('name')
			.find('label')
			.first()
			.should('have.text', 'Project name');
		field('name').should('contain.text', 'Optional');
		field('level')
			.find('label')
			.first()
			.should('have.text', 'Optimization level');
		field('level').should('not.contain.text', 'Optional');
		field('optimize')
			.find('label')
			.first()
			.should('have.text', 'Optimize');
	});

	it('uses the description as the checkbox text', () => {
		cy.get('[data-test="form:control-optimize"]').should(
			'have.text',
			'Lets the compiler optimize'
		);
	});

	it('shows no description for a text field or a dropdown', () => {
		field('name').should(
			'not.contain.text',
			'Used for the output files'
		);
		field('level').should(
			'not.contain.text',
			'Higher levels make the code faster'
		);
	});

	it('uses "Start typing..." as the placeholder of a text field', () => {
		cy.get('[data-test="form:control-name-control-input"]').should(
			'have.attr',
			'placeholder',
			'Start typing...'
		);
	});

	it('reports changes with the id of the control', () => {
		cy.get('[data-test="form:control-optimize"]').click();
		cy.get('@onControlChange').should(
			'have.been.calledWith',
			'optimize',
			true
		);

		cy.get('[data-test="form:control-level"]').click();
		cy.get('[data-test="form:control-level"]')
			.find('vscode-option[value="O2"]')
			.click();
		cy.get('@onControlChange').should(
			'have.been.calledWith',
			'level',
			'O2'
		);
	});
});

describe('DynamicForm checkbox', () => {
	const optimize: TFormControl = {
		id: 'optimize',
		name: 'Optimize',
		type: 'boolean',
		required: true,
		description: 'Lets the compiler optimize'
	};

	/**
	 * A screen that keeps the form's data, as the System Planner does
	 */
	function Screen({
		onChange
	}: Readonly<{
		onChange: (id: string, value: unknown) => void;
	}>): JSX.Element {
		const [values, setValues] = useState<TFormData>({
			optimize: false
		});

		return (
			<>
				<DynamicForm
					controls={[optimize]}
					data={values}
					testId='form'
					onControlChange={(id, value) => {
						onChange(id, value);
						setValues(current => ({...current, [id]: value}));
					}}
				/>
				{/* Changes the value without the user, like a reset */}
				<button
					type='button'
					data-test='reset'
					onClick={() => {
						setValues({optimize: true});
					}}
				>
					Reset
				</button>
			</>
		);
	}

	it('reports a toggle made with the keyboard', () => {
		cy.mount(<Screen onChange={cy.stub().as('onChange')} />);

		cy.get('[data-test="form:control-optimize"]').focus();
		cy.focused().realPress('Space');

		cy.get('@onChange').should(
			'have.been.calledOnceWith',
			'optimize',
			true
		);
	});

	it('reports a click once, also when the screen applies the new value', () => {
		cy.mount(<Screen onChange={cy.stub().as('onChange')} />);

		cy.get('[data-test="form:control-optimize"]').click();
		cy.get('[data-test="form:control-optimize"]').should(
			'have.prop',
			'checked',
			true
		);
		cy.get('@onChange').should(
			'have.been.calledOnceWith',
			'optimize',
			true
		);

		cy.get('[data-test="form:control-optimize"]').click();
		cy.get('@onChange').should('have.been.calledTwice');
		cy.get('@onChange').should(
			'have.been.calledWith',
			'optimize',
			false
		);
	});

	it('does not report a value the screen applies itself', () => {
		cy.mount(<Screen onChange={cy.stub().as('onChange')} />);

		cy.get('[data-test="reset"]').click();
		cy.get('[data-test="form:control-optimize"]').should(
			'have.prop',
			'checked',
			true
		);
		cy.get('@onChange').should('not.have.been.called');
	});

	it('reports a second toggle made before the screen applies the first', () => {
		const onControlChange = cy.stub();

		// The screen hasn't applied anything yet: data stays false
		cy.mount(
			<DynamicForm
				controls={[optimize]}
				data={{optimize: false}}
				testId='form'
				onControlChange={onControlChange}
			/>
		);

		cy.get('[data-test="form:control-optimize"]').click();
		cy.get('[data-test="form:control-optimize"]').click();

		cy.wrap(onControlChange).should('have.been.calledTwice');
		cy.wrap(onControlChange)
			.its('firstCall.args')
			.should('deep.equal', ['optimize', true]);
		cy.wrap(onControlChange)
			.its('secondCall.args')
			.should('deep.equal', ['optimize', false]);
	});

	// The toolkit's React wrapper applies `checked` on every render, so a
	// render with the old value moves the box back to it: the box and the
	// data agree again, and that change is not the user's
	it('does not report the old value when the form renders before the screen applies a toggle', () => {
		const onControlChange = cy.stub();
		const form = () => (
			<DynamicForm
				controls={[optimize]}
				data={{optimize: false}}
				testId='form'
				onControlChange={onControlChange}
			/>
		);

		cy.mount(form()).then(({rerender}) => {
			cy.get('[data-test="form:control-optimize"]').click();
			cy.wrap(onControlChange).should(
				'have.been.calledOnceWith',
				'optimize',
				true
			);

			cy.then(() => rerender(form()));
			cy.get('[data-test="form:control-optimize"]').should(
				'have.prop',
				'checked',
				false
			);
			cy.wrap(onControlChange).should('have.been.calledOnce');

			cy.get('[data-test="form:control-optimize"]').click();
			cy.get('[data-test="form:control-optimize"]').should(
				'have.prop',
				'checked',
				true
			);
			cy.wrap(onControlChange).should('have.been.calledTwice');
			cy.wrap(onControlChange)
				.its('secondCall.args')
				.should('deep.equal', ['optimize', true]);
		});
	});

	// A screen may render at once, inside the change handler, and refuse the
	// change: the box goes back to the old value, and the next toggle is the
	// user's again
	it('reports the next toggle after a screen refuses one while rendering at once', () => {
		const onChange = cy.stub();

		function RefusingScreen(): JSX.Element {
			const [, setRenders] = useState(0);

			return (
				<DynamicForm
					controls={[optimize]}
					data={{optimize: false}}
					testId='form'
					onControlChange={(id, value) => {
						onChange(id, value);
						flushSync(() => {
							setRenders(renders => renders + 1);
						});
					}}
				/>
			);
		}

		cy.mount(<RefusingScreen />);

		cy.get('[data-test="form:control-optimize"]').click();
		cy.get('[data-test="form:control-optimize"]').should(
			'have.prop',
			'checked',
			false
		);
		cy.get('[data-test="form:control-optimize"]').click();

		cy.wrap(onChange).should('have.been.calledTwice');
		cy.wrap(onChange)
			.its('secondCall.args')
			.should('deep.equal', ['optimize', true]);
	});
});
